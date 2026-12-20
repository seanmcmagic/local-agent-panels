// FrameServer.cpp - a tiny viewport + build server for the ComfyUI agent panel's Unreal window (like its Blender
// one). The ComfyUI panel's agent can watch the level, and build in it. The contract is shared with the Unity panel:
//
//   GET  /status          -> {"online":true,"app":"unreal","version":"5.9.0","view":"viewport","throttled":false,...}
//   GET  /frame.jpg?w=960 -> JPEG of the active level editor viewport (w default 960, max 1920), cached ~150 ms
//   POST /exec   {"code":"<python>"} -> {ok, printed, error?}: Unreal Python on the game thread, in one undo step
//   POST /look   {}                  -> {ok, image (base64 jpeg), scene: "<n> actors in level '<name>'"}
//   POST /select {"names":[...]}     -> {ok, image, selected, missing}: select actors by label and frame them
//
// Safety: 127.0.0.1 only (pinned with SetListenerBindAddress, whatever [HTTPServer.Listeners] says), port 9887
// or the CMCP_UNREAL_FRAME_PORT env var. Any request whose Origin header is present and isn't http://127.0.0.1:8188
// or http://localhost:8188 gets 403. A POST with no Origin (curl, ComfyUI's Python side) also needs the header
// X-CMCP-Token to match the token written at start to %LOCALAPPDATA%\cmcp\unreal-frame-token.txt (a new token each
// editor run). /exec never saves or deletes anything by itself; only code that asks for it does.
// Every response carries Cache-Control: no-store. The allowed origins also get CORS headers and an OPTIONS preflight.
//
// Why Unreal's HTTPServer module and not a Python thread: its handlers run from the core ticker, which is the game
// thread, so viewport reads and Python execution need no cross-thread hand-off. It holds no Python GIL while ComfyUI
// polls at 5 fps, and it starts and stops with this C++ module. (Epic's own ModelContextProtocol plugin uses the same
// module, loopback-pinned.) The cost: like everything on the game thread it only answers as often as the editor
// ticks, so a throttled background editor answers slowly. /status reports that as "throttled":true. The README says
// to switch "Use Less CPU when in Background" off.

#include "FrameServer.h"

#include "HttpServerModule.h"
#include "IHttpRouter.h"
#include "HttpServerRequest.h"
#include "HttpServerResponse.h"
#include "HttpPath.h"
#include "Containers/Ticker.h"
#include "LevelEditor.h"
#include "IAssetViewport.h"
#include "EditorViewportClient.h"
#include "UnrealClient.h"
#include "ImageUtils.h"
#include "ImageCore.h"
#include "RenderingThread.h"
#include "Misc/EngineVersion.h"
#include "Misc/FileHelper.h"
#include "Misc/Paths.h"
#include "Misc/Base64.h"
#include "Misc/Guid.h"
#include "HAL/PlatformMisc.h"
#include "HAL/FileManager.h"
#include "Modules/ModuleManager.h"
#include "Dom/JsonObject.h"
#include "Serialization/JsonReader.h"
#include "Serialization/JsonSerializer.h"
#include "Policies/CondensedJsonPrintPolicy.h"
#include "IPythonScriptPlugin.h"
#include "PythonScriptTypes.h"
#include "ScopedTransaction.h"
#include "Editor.h"
#include "Engine/Selection.h"
#include "EngineUtils.h"
#include "GameFramework/Actor.h"

#define LOCTEXT_NAMESPACE "LapFrameServer"

DEFINE_LOG_CATEGORY_STATIC(LogLapFrames, Log, All);

namespace LapFrames
{
	static uint32 Port = 9887;   // Blender holds 9876-9877; Unity and Unreal sit clear of it
	static TSharedPtr<IHttpRouter> Router;
	static TArray<FHttpRouteHandle> Routes;
	static FTSTicker::FDelegateHandle TickHandle;
	static FString Token, TokenFile;

	// ~150 ms cache, keyed by requested width
	static TArray64<uint8> CachedJpeg;
	static int32 CachedWidth = 0;
	static double CachedAt = -1.0;

	// tick-rate tracking for "throttled"
	static double SmoothedDelta = 0.0;
	static double LastTick = 0.0;
	static int64 FramesServed = 0, Execs = 0;

	static FString Header(const FHttpServerRequest& Req, const TCHAR* Name)
	{
		// The server lower-cases header names.
		const TArray<FString>* V = Req.Headers.Find(FString(Name).ToLower());
		return V && V->Num() > 0 ? (*V)[0] : FString();
	}

	static bool IsAllowedOrigin(const FString& O)
	{
		return O == TEXT("http://127.0.0.1:8188") || O == TEXT("http://localhost:8188");
	}

	static void Send(const FHttpServerRequest& Req, const FHttpResultCallback& Done, TUniquePtr<FHttpServerResponse> R)
	{
		R->Headers.FindOrAdd(TEXT("Cache-Control")).Add(TEXT("no-store"));
		const FString O = Header(Req, TEXT("Origin"));
		if (IsAllowedOrigin(O))
		{
			R->Headers.FindOrAdd(TEXT("Access-Control-Allow-Origin")).Add(O);
			R->Headers.FindOrAdd(TEXT("Vary")).Add(TEXT("Origin"));
		}
		Done(MoveTemp(R));
	}

	static void SendJson(const FHttpServerRequest& Req, const FHttpResultCallback& Done, const TSharedRef<FJsonObject>& J,
		EHttpServerResponseCodes Code = EHttpServerResponseCodes::Ok)
	{
		FString S;
		TSharedRef<TJsonWriter<TCHAR, TCondensedJsonPrintPolicy<TCHAR>>> W = TJsonWriterFactory<TCHAR, TCondensedJsonPrintPolicy<TCHAR>>::Create(&S);
		FJsonSerializer::Serialize(J, W);
		TUniquePtr<FHttpServerResponse> R = FHttpServerResponse::Create(S, TEXT("application/json"));
		R->Code = Code;
		Send(Req, Done, MoveTemp(R));
	}

	static void SendError(const FHttpServerRequest& Req, const FHttpResultCallback& Done, EHttpServerResponseCodes Code, const FString& Msg)
	{
		TSharedRef<FJsonObject> J = MakeShared<FJsonObject>();
		J->SetBoolField(TEXT("ok"), false);
		J->SetStringField(TEXT("error"), Msg);
		SendJson(Req, Done, J, Code);
	}

	/** GET: refuse a foreign Origin. POST: also need an allowed Origin, or (no Origin) the token. */
	static bool Gate(const FHttpServerRequest& Req, const FHttpResultCallback& Done, bool bWrite)
	{
		const FString O = Header(Req, TEXT("Origin"));
		if (!O.IsEmpty() && !IsAllowedOrigin(O))
		{
			SendError(Req, Done, EHttpServerResponseCodes::Forbidden, TEXT("origin not allowed"));
			return false;
		}
		if (bWrite && O.IsEmpty() && (Token.IsEmpty() || Header(Req, TEXT("X-CMCP-Token")) != Token))
		{
			SendError(Req, Done, EHttpServerResponseCodes::Forbidden,
				TEXT("POST without an allowed Origin needs X-CMCP-Token (see token_file in /status)"));
			return false;
		}
		return true;
	}

	static TSharedPtr<FJsonObject> BodyJson(const FHttpServerRequest& Req)
	{
		if (Req.Body.Num() == 0)
		{
			return MakeShared<FJsonObject>();
		}
		FUTF8ToTCHAR Conv(reinterpret_cast<const ANSICHAR*>(Req.Body.GetData()), Req.Body.Num());
		const FString Text(Conv.Length(), Conv.Get());
		TSharedPtr<FJsonObject> J;
		TSharedRef<TJsonReader<>> Rd = TJsonReaderFactory<>::Create(Text);
		return FJsonSerializer::Deserialize(Rd, J) && J.IsValid() ? J : nullptr;
	}

	static bool Throttled()
	{
		return SmoothedDelta > 0.2;   // the editor ticking slower than 5 fps
	}

	static FViewport* ActiveViewport()
	{
		FLevelEditorModule* LE = FModuleManager::GetModulePtr<FLevelEditorModule>("LevelEditor");
		if (!LE)
		{
			return nullptr;
		}
		TSharedPtr<IAssetViewport> V = LE->GetFirstActiveViewport();
		return V.IsValid() ? V->GetActiveViewport() : nullptr;
	}

	static UWorld* EditorWorld()
	{
		return GEditor ? GEditor->GetEditorWorldContext().World() : nullptr;
	}

	static FString SceneSummary()
	{
		UWorld* W = EditorWorld();
		if (!W)
		{
			return TEXT("no editor world");
		}
		int32 N = 0;
		for (TActorIterator<AActor> It(W); It; ++It)
		{
			if (!It->IsA<AWorldSettings>() && !It->IsHiddenEd() && It->GetClass()->GetName() != TEXT("Brush"))
			{
				++N;
			}
		}
		return FString::Printf(TEXT("%d actors in level '%s'"), N, *W->GetMapName());
	}

	/** Game thread: optionally redraw, read the viewport's backbuffer, scale to Width, encode JPEG. */
	static bool Capture(int32 Width, TArray64<uint8>& Out, FString& Why, bool bRedraw)
	{
		FViewport* VP = ActiveViewport();
		if (!VP)
		{
			Why = TEXT("no active level viewport");
			return false;
		}
		const FIntPoint Size = VP->GetSizeXY();
		if (Size.X <= 0 || Size.Y <= 0)
		{
			Why = TEXT("viewport has no size (minimised?)");
			return false;
		}
		if (bRedraw)
		{
			VP->Draw(true);   // show what /exec or /select just changed, not the last frame drawn
			FlushRenderingCommands();
		}
		TArray<FColor> Px;
		if (!VP->ReadPixels(Px) || Px.Num() != Size.X * Size.Y)
		{
			Why = TEXT("viewport read failed");
			return false;
		}
		int32 W = Size.X, H = Size.Y;
		if (Width < W)
		{
			const int32 NW = FMath::Max(16, Width) & ~1;
			const int32 NH = FMath::Max(2, int32(int64(H) * NW / W)) & ~1;
			TArray<FColor> Small;
			Small.SetNumUninitialized(NW * NH);
			FImageUtils::ImageResize(W, H, Px, NW, NH, Small, false, true);
			Px = MoveTemp(Small);
			W = NW;
			H = NH;
		}
		for (FColor& C : Px)
		{
			C.A = 255;
		}
		FImageView View(Px.GetData(), W, H, EGammaSpace::sRGB);
		if (!FImageUtils::CompressImage(Out, TEXT("jpg"), View, 80))
		{
			Why = TEXT("jpeg encode failed");
			return false;
		}
		return true;
	}

	static void AddImage(TSharedRef<FJsonObject> J, int32 Width)
	{
		TArray64<uint8> Jpeg;
		FString Why;
		if (Capture(Width, Jpeg, Why, true))
		{
			J->SetStringField(TEXT("image"), FBase64::Encode(Jpeg.GetData(), Jpeg.Num()));
			CachedAt = -1.0;
		}
		else
		{
			J->SetStringField(TEXT("image_error"), Why);
		}
	}

	static int32 WidthArg(const TSharedPtr<FJsonObject>& J, int32 Default)
	{
		double W = Default;
		if (J.IsValid())
		{
			J->TryGetNumberField(TEXT("w"), W);
		}
		return FMath::Clamp(int32(W) <= 0 ? Default : int32(W), 16, 1920);
	}

	// ------------------------------------------------------------------ routes ----

	static bool HandleOptions(const FHttpServerRequest& Req, const FHttpResultCallback& Done)
	{
		const FString O = Header(Req, TEXT("Origin"));
		if (!IsAllowedOrigin(O))
		{
			Send(Req, Done, FHttpServerResponse::Error(EHttpServerResponseCodes::Forbidden));
			return true;
		}
		TUniquePtr<FHttpServerResponse> R = FHttpServerResponse::Create(FString(), TEXT("text/plain"));
		R->Code = EHttpServerResponseCodes::NoContent;
		R->Headers.FindOrAdd(TEXT("Access-Control-Allow-Methods")).Add(TEXT("GET, POST, OPTIONS"));
		R->Headers.FindOrAdd(TEXT("Access-Control-Allow-Headers")).Add(TEXT("Content-Type, X-CMCP-Token"));
		R->Headers.FindOrAdd(TEXT("Access-Control-Max-Age")).Add(TEXT("600"));
		Send(Req, Done, MoveTemp(R));
		return true;
	}

	static bool HandleStatus(const FHttpServerRequest& Req, const FHttpResultCallback& Done)
	{
		if (!Gate(Req, Done, false))
		{
			return true;
		}
		TSharedRef<FJsonObject> J = MakeShared<FJsonObject>();
		J->SetBoolField(TEXT("online"), true);
		J->SetStringField(TEXT("app"), TEXT("unreal"));
		J->SetStringField(TEXT("version"), FEngineVersion::Current().ToString(EVersionComponent::Patch));
		J->SetStringField(TEXT("view"), TEXT("viewport"));
		J->SetBoolField(TEXT("throttled"), Throttled());
		J->SetNumberField(TEXT("tick_ms"), FMath::RoundToInt(SmoothedDelta * 1000.0));
		J->SetBoolField(TEXT("has_viewport"), ActiveViewport() != nullptr);
		J->SetNumberField(TEXT("frames_served"), double(FramesServed));
		J->SetNumberField(TEXT("execs"), double(Execs));
		J->SetStringField(TEXT("scene"), SceneSummary());
		J->SetStringField(TEXT("token_file"), TokenFile);
		TArray<TSharedPtr<FJsonValue>> R;
		for (const TCHAR* S : { TEXT("GET /status"), TEXT("GET /frame.jpg"), TEXT("POST /exec"), TEXT("POST /look"), TEXT("POST /select") })
		{
			R.Add(MakeShared<FJsonValueString>(S));
		}
		J->SetArrayField(TEXT("routes"), R);
		SendJson(Req, Done, J);
		return true;
	}

	static bool HandleFrame(const FHttpServerRequest& Req, const FHttpResultCallback& Done)
	{
		if (!Gate(Req, Done, false))
		{
			return true;
		}
		int32 Width = 960;
		if (const FString* W = Req.QueryParams.Find(TEXT("w")))
		{
			Width = FCString::Atoi(**W);
		}
		Width = FMath::Clamp(Width <= 0 ? 960 : Width, 16, 1920);

		const double Now = FPlatformTime::Seconds();
		if (!(CachedAt >= 0.0 && Now - CachedAt < 0.15 && CachedWidth == Width && CachedJpeg.Num() > 0))
		{
			TArray64<uint8> Jpeg;
			FString Why;
			if (!Capture(Width, Jpeg, Why, false))
			{
				Send(Req, Done, FHttpServerResponse::Error(EHttpServerResponseCodes::ServiceUnavail, TEXT("no_frame"), Why));
				return true;
			}
			CachedJpeg = MoveTemp(Jpeg);
			CachedWidth = Width;
			CachedAt = Now;
		}
		++FramesServed;
		TArray<uint8> Bytes(CachedJpeg.GetData(), int32(CachedJpeg.Num()));
		Send(Req, Done, FHttpServerResponse::Create(MoveTemp(Bytes), TEXT("image/jpeg")));
		return true;
	}

	static bool HandleExec(const FHttpServerRequest& Req, const FHttpResultCallback& Done)
	{
		if (!Gate(Req, Done, true))
		{
			return true;
		}
		TSharedPtr<FJsonObject> In = BodyJson(Req);
		FString Code;
		if (!In.IsValid() || !In->TryGetStringField(TEXT("code"), Code) || Code.TrimStartAndEnd().IsEmpty())
		{
			SendError(Req, Done, EHttpServerResponseCodes::BadRequest, TEXT("body must be {\"code\": \"<python>\"}"));
			return true;
		}
		IPythonScriptPlugin* Py = IPythonScriptPlugin::Get();
		if (!Py || !Py->IsPythonAvailable())
		{
			SendError(Req, Done, EHttpServerResponseCodes::ServiceUnavail, TEXT("Python is not available in this editor"));
			return true;
		}
		FPythonCommandEx Cmd;
		Cmd.Command = Code;   // ExecuteFile mode runs a literal multi-statement script
		Cmd.ExecutionMode = EPythonCommandExecutionMode::ExecuteFile;
		Cmd.FileExecutionScope = EPythonFileExecutionScope::Public;   // keeps names between calls, like a console
		bool bOk;
		{
			FScopedTransaction Tx(LOCTEXT("CmcpExec", "ComfyUI agent: Python"));   // Ctrl+Z undoes the whole call
			bOk = Py->ExecPythonCommandEx(Cmd);
		}
		++Execs;
		CachedAt = -1.0;
		FString Printed, Error;
		for (const FPythonLogOutputEntry& E : Cmd.LogOutput)
		{
			FString& Dst = E.Type == EPythonLogOutputType::Error ? Error : Printed;
			Dst += E.Output;
			if (!E.Output.EndsWith(TEXT("\n")))
			{
				Dst += TEXT("\n");
			}
		}
		if (!bOk && Error.IsEmpty())
		{
			Error = Cmd.CommandResult.IsEmpty() ? TEXT("Python failed") : Cmd.CommandResult;
		}
		TSharedRef<FJsonObject> J = MakeShared<FJsonObject>();
		J->SetBoolField(TEXT("ok"), bOk);
		J->SetStringField(TEXT("printed"), Printed.Right(20000));
		if (!bOk)
		{
			J->SetStringField(TEXT("error"), Error.Right(8000));
		}
		SendJson(Req, Done, J);
		return true;
	}

	static bool HandleLook(const FHttpServerRequest& Req, const FHttpResultCallback& Done)
	{
		if (!Gate(Req, Done, true))
		{
			return true;
		}
		TSharedRef<FJsonObject> J = MakeShared<FJsonObject>();
		AddImage(J, WidthArg(BodyJson(Req), 960));
		J->SetBoolField(TEXT("ok"), J->HasField(TEXT("image")));
		J->SetStringField(TEXT("scene"), SceneSummary());
		SendJson(Req, Done, J);
		return true;
	}

	static bool HandleSelect(const FHttpServerRequest& Req, const FHttpResultCallback& Done)
	{
		if (!Gate(Req, Done, true))
		{
			return true;
		}
		TSharedPtr<FJsonObject> In = BodyJson(Req);
		const TArray<TSharedPtr<FJsonValue>>* Names = nullptr;
		UWorld* W = EditorWorld();
		if (!In.IsValid() || !In->TryGetArrayField(TEXT("names"), Names) || !W)
		{
			SendError(Req, Done, EHttpServerResponseCodes::BadRequest, TEXT("body must be {\"names\": [\"Label\", ...]}"));
			return true;
		}
		TArray<AActor*> Found;
		TArray<TSharedPtr<FJsonValue>> Missing, Selected;
		GEditor->SelectNone(false, true);
		for (const TSharedPtr<FJsonValue>& V : *Names)
		{
			const FString Name = V->AsString();
			AActor* Hit = nullptr;
			for (TActorIterator<AActor> It(W); It; ++It)
			{
				if (It->GetActorLabel() == Name || It->GetName() == Name)
				{
					Hit = *It;
					break;
				}
			}
			if (Hit)
			{
				GEditor->SelectActor(Hit, true, false);
				Found.Add(Hit);
				Selected.Add(MakeShared<FJsonValueString>(Name));
			}
			else
			{
				Missing.Add(MakeShared<FJsonValueString>(Name));
			}
		}
		GEditor->NoteSelectionChange();
		if (Found.Num() > 0)
		{
			// Frame them in OUR viewport's client. (GEditor->MoveViewportCamerasToActor targets the "current"
			// level viewport, which an unfocused or offscreen editor may not have: MEASURED, the view didn't move.)
			FBox Box(ForceInit);
			for (AActor* A : Found)
			{
				Box += A->GetComponentsBoundingBox(/*bNonColliding*/ true);
			}
			FLevelEditorModule* LE = FModuleManager::GetModulePtr<FLevelEditorModule>("LevelEditor");
			TSharedPtr<IAssetViewport> V = LE ? LE->GetFirstActiveViewport() : nullptr;
			if (V.IsValid() && Box.IsValid)
			{
				V->GetAssetViewportClient().FocusViewportOnBox(Box.ExpandBy(Box.GetExtent().GetMax() * 0.25f + 50.f), /*bInstant*/ true);
				V->GetAssetViewportClient().Invalidate();
			}
		}
		TSharedRef<FJsonObject> J = MakeShared<FJsonObject>();
		J->SetBoolField(TEXT("ok"), Found.Num() > 0);
		J->SetArrayField(TEXT("selected"), Selected);
		J->SetArrayField(TEXT("missing"), Missing);
		AddImage(J, WidthArg(In, 960));
		SendJson(Req, Done, J);
		return true;
	}

	static void WriteToken()
	{
		Token = FGuid::NewGuid().ToString(EGuidFormats::Digits) + FGuid::NewGuid().ToString(EGuidFormats::Digits);
		const FString Base = FPlatformMisc::GetEnvironmentVariable(TEXT("LOCALAPPDATA"));
		const FString Dir = FPaths::Combine(Base.IsEmpty() ? FPaths::ProjectSavedDir() : Base, TEXT("cmcp"));
		IFileManager::Get().MakeDirectory(*Dir, true);
		TokenFile = FPaths::ConvertRelativePathToFull(FPaths::Combine(Dir, TEXT("unreal-frame-token.txt")));
		if (!FFileHelper::SaveStringToFile(Token, *TokenFile, FFileHelper::EEncodingOptions::ForceUTF8WithoutBOM))
		{
			UE_LOG(LogLapFrames, Warning, TEXT("Frame server: could not write %s; token-only POSTs will fail"), *TokenFile);
			TokenFile.Empty();
		}
	}
}

void FLapFrameServer::Start()
{
	using namespace LapFrames;
	if (Router.IsValid())
	{
		return;
	}
	const FString Env = FPlatformMisc::GetEnvironmentVariable(TEXT("CMCP_UNREAL_FRAME_PORT"));
	if (!Env.IsEmpty() && FCString::Atoi(*Env) > 0 && FCString::Atoi(*Env) < 65536)
	{
		Port = uint32(FCString::Atoi(*Env));
	}
	FHttpServerModule& Http = FHttpServerModule::Get();
	Http.SetListenerBindAddress(Port, TEXT("127.0.0.1"));
	Router = Http.GetHttpRouter(Port, /*bFailOnBindFailure*/ true);
	if (!Router.IsValid())
	{
		UE_LOG(LogLapFrames, Warning, TEXT("Frame server: could not bind 127.0.0.1:%u"), Port);
		return;
	}
	WriteToken();
	auto Bind = [](const TCHAR* Path, EHttpServerRequestVerbs Verb, bool (*Fn)(const FHttpServerRequest&, const FHttpResultCallback&))
	{
		Routes.Add(Router->BindRoute(FHttpPath(Path), Verb, FHttpRequestHandler::CreateStatic(Fn)));
	};
	Bind(TEXT("/status"), EHttpServerRequestVerbs::VERB_GET, &HandleStatus);
	Bind(TEXT("/frame.jpg"), EHttpServerRequestVerbs::VERB_GET, &HandleFrame);
	Bind(TEXT("/exec"), EHttpServerRequestVerbs::VERB_POST, &HandleExec);
	Bind(TEXT("/look"), EHttpServerRequestVerbs::VERB_POST, &HandleLook);
	Bind(TEXT("/select"), EHttpServerRequestVerbs::VERB_POST, &HandleSelect);
	for (const TCHAR* P : { TEXT("/status"), TEXT("/frame.jpg"), TEXT("/exec"), TEXT("/look"), TEXT("/select") })
	{
		Bind(P, EHttpServerRequestVerbs::VERB_OPTIONS, &HandleOptions);
	}
	Http.StartListener(Port);
	LastTick = FPlatformTime::Seconds();
	TickHandle = FTSTicker::GetCoreTicker().AddTicker(FTickerDelegate::CreateLambda([](float)
	{
		const double Now = FPlatformTime::Seconds();
		const double D = Now - LastTick;
		LastTick = Now;
		SmoothedDelta = SmoothedDelta <= 0.0 ? D : SmoothedDelta * 0.8 + D * 0.2;
		return true;
	}));
	UE_LOG(LogLapFrames, Log, TEXT("Frame server on http://127.0.0.1:%u (token file %s)"), Port, *TokenFile);
}

void FLapFrameServer::Stop()
{
	using namespace LapFrames;
	if (TickHandle.IsValid())
	{
		FTSTicker::GetCoreTicker().RemoveTicker(TickHandle);
		TickHandle.Reset();
	}
	if (Router.IsValid())
	{
		for (const FHttpRouteHandle& H : Routes)
		{
			Router->UnbindRoute(H);
		}
		Routes.Empty();
		if (FHttpServerModule* Http = FModuleManager::GetModulePtr<FHttpServerModule>("HTTPServer"))
		{
			Http->StopListener(Port);
		}
		Router.Reset();
	}
	if (!TokenFile.IsEmpty())
	{
		IFileManager::Get().Delete(*TokenFile, false, true, true);   // a stale token is useless; don't leave it lying around
	}
	Token.Empty();
	CachedJpeg.Empty();
	CachedAt = -1.0;
}

#undef LOCTEXT_NAMESPACE
