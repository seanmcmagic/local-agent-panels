#include "LocalAgentPanelLibrary.h"
#include "PanelState.h"
#include "LocalAgentPanelSettings.h"
#include "Dialog/SCustomDialog.h"
#include "Interfaces/IPluginManager.h"
#include "Widgets/SBoxPanel.h"
#include "Widgets/Layout/SBox.h"
#include "Widgets/Text/STextBlock.h"
#include "Styling/AppStyle.h"
#include "Misc/Paths.h"
#include "Editor.h"
#include "LevelEditorViewport.h"
#include "SLocalAgentPanel.h"

#include "AssetCompilingManager.h"
#include "ShaderCompiler.h"
#include "WorldPartition/WorldPartitionHelpers.h"
#include "HAL/PlatformProcess.h"
#include "RenderingThread.h"
#include "Framework/Application/SlateApplication.h"
#include "Framework/Docking/TabManager.h"
#include "Widgets/SWindow.h"
#include "Slate/WidgetRenderer.h"
#include "Engine/TextureRenderTarget2D.h"
#include "ImageUtils.h"
#include "Misc/FileHelper.h"
#include "Serialization/BufferArchive.h"
#include "Dom/JsonObject.h"
#include "Serialization/JsonSerializer.h"

void ULocalAgentPanelLibrary::AppendMessage(const FString& Kind, const FString& Text, const FString& ImagePath)
{
	FPanelState& S = FPanelState::Get();
	S.Messages.Add({ Kind, Text, ImagePath });
	if (S.Messages.Num() > 200)
	{
		S.Messages.RemoveAt(0, S.Messages.Num() - 200);
	}
	S.Touch();
}

void ULocalAgentPanelLibrary::ClearMessages()
{
	FPanelState::Get().Messages.Reset();
	FPanelState::Get().Touch();
}

void ULocalAgentPanelLibrary::SetBusy(bool bBusy)
{
	FPanelState::Get().bBusy = bBusy;
	FPanelState::Get().Touch();
}

void ULocalAgentPanelLibrary::SetSetup(const FString& Json)
{
	FPanelState& S = FPanelState::Get();
	if (S.SetupJson != Json)
	{
		S.SetupJson = Json;
		S.Touch();
	}
}

void ULocalAgentPanelLibrary::SetAttachments(const TArray<FString>& Paths, const FString& Note)
{
	FPanelState& S = FPanelState::Get();
	S.Attachments = Paths;
	S.AttachNote = Note;
	S.Touch();
}

void ULocalAgentPanelLibrary::SetStatus(const FString& Status, const FString& Model)
{
	FPanelState& S = FPanelState::Get();
	if (S.Status != Status || S.Model != Model)
	{
		S.Status = Status;
		S.Model = Model;
		S.Touch();
	}
}

void ULocalAgentPanelLibrary::SetContext(int32 Used, int32 Size)
{
	FPanelState& S = FPanelState::Get();
	if (S.ContextUsed != Used || (Size > 0 && S.ContextSize != Size))
	{
		S.ContextUsed = Used;
		if (Size > 0)
		{
			S.ContextSize = Size;
		}
		S.Touch();
	}
}

bool ULocalAgentPanelLibrary::ScreenshotEditorToPng(const FString& Path)
{
	if (IsRunningCommandlet() || !FSlateApplication::IsInitialized())
	{
		return false;
	}
	TSharedPtr<SWindow> Win = FGlobalTabmanager::Get()->GetRootWindow();
	if (!Win.IsValid())
	{
		Win = FSlateApplication::Get().GetActiveTopLevelWindow();
	}
	if (!Win.IsValid())
	{
		return false;
	}
	TArray<FColor> Px;
	FIntVector Size;
	if (!FSlateApplication::Get().TakeScreenshot(Win.ToSharedRef(), Px, Size) || Px.Num() == 0)
	{
		return false;
	}
	for (FColor& C : Px)
	{
		C.A = 255;
	}
	TArray64<uint8> Png;
	FImageUtils::PNGCompressImageArray(Size.X, Size.Y, TArrayView64<const FColor>(Px.GetData(), Px.Num()), Png);
	return FFileHelper::SaveArrayToFile(Png, *Path);
}

bool ULocalAgentPanelLibrary::CaptureEditorFrame(const FString& Path, int32 MaxWidth)
{
	if (IsRunningCommandlet() || !FSlateApplication::IsInitialized())
	{
		return false;
	}
	TSharedPtr<SWindow> Win = FGlobalTabmanager::Get()->GetRootWindow();
	if (!Win.IsValid())
	{
		return false;
	}
	TArray<FColor> Px;
	FIntVector Size;
	if (!FSlateApplication::Get().TakeScreenshot(Win.ToSharedRef(), Px, Size) || Px.Num() == 0)
	{
		return false;
	}
	int32 W = Size.X, H = Size.Y;
	if (MaxWidth > 0 && W > MaxWidth)
	{
		const int32 NW = MaxWidth & ~1;
		const int32 NH = (int32(int64(H) * NW / W)) & ~1;
		TArray<FColor> Small;
		Small.SetNumUninitialized(NW * NH);
		FImageUtils::ImageResize(W, H, Px, NW, NH, Small, false, true);
		Px = MoveTemp(Small);
		W = NW;
		H = NH;
	}
	else
	{
		for (FColor& C : Px)
		{
			C.A = 255;
		}
	}
	FIntRect All(0, 0, W, H);
	FString Out;
	return FFileHelper::CreateBitmap(*Path, W, H, Px.GetData(), &All, &IFileManager::Get(), &Out, false);
}

FString ULocalAgentPanelLibrary::TakeCommand()
{
	TArray<FString>& C = FPanelState::Get().Commands;
	if (C.Num() == 0)
	{
		return FString();
	}
	FString Out = C[0];
	C.RemoveAt(0);
	return Out;
}

void ULocalAgentPanelLibrary::PushCommand(const FString& Command)
{
	FPanelState::Get().Commands.Add(Command);
}

bool ULocalAgentPanelLibrary::IsInteractive()
{
	return !IsRunningCommandlet() && FSlateApplication::IsInitialized();
}

int32 ULocalAgentPanelLibrary::PumpEngine(float Seconds)
{
	UWorld* World = GEditor ? GEditor->GetEditorWorldContext().World() : nullptr;
	if (!World)
	{
		return 0;
	}
	const double End = FPlatformTime::Seconds() + FMath::Clamp(Seconds, 0.0f, 120.0f);
	int32 Ticks = 0;
	do
	{
		FWorldPartitionHelpers::FakeEngineTick(World);
		++Ticks;
		FPlatformProcess::Sleep(0.005f);
	} while (FPlatformTime::Seconds() < End && Ticks < 600);
	return Ticks;
}

void ULocalAgentPanelLibrary::FinishCompilation()
{
	FAssetCompilingManager::Get().FinishAllCompilation();
	if (GShaderCompilingManager)
	{
		GShaderCompilingManager->FinishAllCompilation();
	}
	FlushRenderingCommands();
}

bool ULocalAgentPanelLibrary::RenderPanelToPng(const FString& Path, int32 Width, int32 Height)
{
	if (!FSlateApplication::IsInitialized() || !FSlateApplication::Get().GetRenderer())
	{
		return false;
	}
	TSharedRef<SLocalAgentPanel> Panel = SNew(SLocalAgentPanel);
	Panel->RebuildNow();
	FWidgetRenderer Renderer(true, true);
	// Two passes: the first lays text out, the second draws it at its final size.
	Renderer.DrawWidget(Panel, FVector2D(Width, Height));
	UTextureRenderTarget2D* RT = Renderer.DrawWidget(Panel, FVector2D(Width, Height));
	if (!RT)
	{
		return false;
	}
	FlushRenderingCommands();
	FBufferArchive Ar;
	if (!FImageUtils::ExportRenderTarget2DAsPNG(RT, Ar))
	{
		return false;
	}
	return FFileHelper::SaveArrayToFile(Ar, *Path);
}

FString ULocalAgentPanelLibrary::GetMessagesJson()
{
	TArray<TSharedPtr<FJsonValue>> Arr;
	for (const FPanelMessage& M : FPanelState::Get().Messages)
	{
		TSharedPtr<FJsonObject> O = MakeShared<FJsonObject>();
		O->SetStringField(TEXT("kind"), M.Kind);
		O->SetStringField(TEXT("text"), M.Text);
		O->SetStringField(TEXT("image"), M.ImagePath);
		Arr.Add(MakeShared<FJsonValueObject>(O));
	}
	FString Out;
	TSharedRef<TJsonWriter<>> W = TJsonWriterFactory<>::Create(&Out);
	FJsonSerializer::Serialize(Arr, W);
	return Out;
}

int32 ULocalAgentPanelLibrary::SetAgentRealtimeOverride(bool bPause)
{
	if (!GEditor)
	{
		return 0;
	}
	const FText Who = NSLOCTEXT("LocalAgentPanel", "RealtimeOverride", "Local Agent (model working)");
	int32 N = 0;
	for (FLevelEditorViewportClient* VC : GEditor->GetLevelViewportClients())
	{
		if (!VC)
		{
			continue;
		}
		if (bPause && !VC->HasRealtimeOverride(Who))
		{
			VC->AddRealtimeOverride(false, Who);
			++N;
		}
		else if (!bPause && VC->HasRealtimeOverride(Who))
		{
			VC->RemoveRealtimeOverride(Who);
			VC->Invalidate();
			++N;
		}
	}
	return N;
}

// ---------------------------------------------------------------- cloud consent card ----
// Spec: shared/agent-core/README.md, "Cloud consent card". Wording: the consent_* keys of the shared prompts.json
// (the plugin's synced copy in Content/Python/agent_core/), filled like compact.mjs fillText().

static TSharedPtr<FJsonObject> LoadSharedPrompts()
{
	TSharedPtr<IPlugin> P = IPluginManager::Get().FindPlugin(TEXT("LocalAgentPanel"));
	FString Text;
	if (!P.IsValid() || !FFileHelper::LoadFileToString(Text, *FPaths::Combine(P->GetContentDir(), TEXT("Python/agent_core/prompts.json"))))
	{
		return nullptr;
	}
	TSharedPtr<FJsonObject> J;
	TSharedRef<TJsonReader<>> R = TJsonReaderFactory<>::Create(Text);
	return FJsonSerializer::Deserialize(R, J) ? J : nullptr;
}

static FString FillText(FString T, const TMap<FString, FString>& Vars)
{
	for (const TPair<FString, FString>& V : Vars)
	{
		T.ReplaceInline(*(TEXT("{") + V.Key + TEXT("}")), *V.Value, ESearchCase::CaseSensitive);
	}
	return T;
}

/** Write only CloudConsent to the user's config. SaveConfig() would also write every other setting as it is in memory
 *  (a script's temporary Backend or ServerUrl included): MEASURED, a test's dead-port ServerUrl landed in the ini that way. */
static void SaveConsentOnly(ULocalAgentPanelSettings* S)
{
	// UpdateSinglePropertyInConfigFile skips array properties unless GUseNewPropertySaving is on (MEASURED: nothing
	// was written), so write this one key through GConfig.
	const FString Section = S->GetClass()->GetPathName();   // "/Script/LocalAgentPanel.LocalAgentPanelSettings"
	const FString File = S->GetClass()->GetConfigName();
	TArray<FString> Lines;
	for (const FLocalAgentConsent& C : S->CloudConsent)
	{
		Lines.Add(FString::Printf(TEXT("(Provider=\"%s\",Choice=\"%s\",At=\"%s\")"), *C.Provider, *C.Choice, *C.At));
	}
	if (Lines.Num() > 0)
	{
		GConfig->SetArray(*Section, TEXT("CloudConsent"), Lines, File);
	}
	else
	{
		GConfig->RemoveKey(*Section, TEXT("CloudConsent"), File);
	}
	GConfig->Flush(false, File);
}

static FString ProviderName(const FString& Provider)
{
	return Provider == TEXT("claude") ? TEXT("Claude") : Provider;
}

FString ULocalAgentPanelLibrary::GetCloudConsentJson(const FString& Provider)
{
	const ULocalAgentPanelSettings* S = GetDefault<ULocalAgentPanelSettings>();
	for (const FLocalAgentConsent& C : S->CloudConsent)
	{
		if (C.Provider == Provider)
		{
			return FString::Printf(TEXT("{\"provider\":\"%s\",\"choice\":\"%s\",\"at\":\"%s\"}"), *C.Provider, *C.Choice, *C.At);
		}
	}
	return FString();
}

void ULocalAgentPanelLibrary::SetCloudConsent(const FString& Provider, const FString& Choice)
{
	ULocalAgentPanelSettings* S = GetMutableDefault<ULocalAgentPanelSettings>();
	if (Choice.IsEmpty())   // forget the answer: the card shows again on the next switch
	{
		S->CloudConsent.RemoveAll([&](const FLocalAgentConsent& C) { return C.Provider == Provider; });
		SaveConsentOnly(S);
		return;
	}
	FLocalAgentConsent* Found = S->CloudConsent.FindByPredicate([&](const FLocalAgentConsent& C) { return C.Provider == Provider; });
	if (!Found)
	{
		Found = &S->CloudConsent.AddDefaulted_GetRef();
		Found->Provider = Provider;
	}
	Found->Choice = Choice;
	Found->At = FDateTime::UtcNow().ToIso8601();
	SaveConsentOnly(S);
}

FString ULocalAgentPanelLibrary::ShowCloudConsent(const FString& Provider)
{
	if (!IsInteractive() || !FSlateApplication::IsInitialized())
	{
		return FString();
	}
	TSharedPtr<FJsonObject> P = LoadSharedPrompts();
	if (!P.IsValid())
	{
		return FString();   // no wording, no card: the caller stays local
	}
	TMap<FString, FString> Vars;
	Vars.Add(TEXT("provider"), ProviderName(Provider));
	Vars.Add(TEXT("cost"), TEXT("a few cents to a dollar, depending on the build"));
	Vars.Add(TEXT("results_link"), P->GetStringField(TEXT("consent_results_link")));   // no results page yet: plain words
	auto Key = [&](const TCHAR* K) { return FText::FromString(FillText(P->GetStringField(K), Vars)); };

	TSharedRef<SVerticalBox> Body = SNew(SVerticalBox);
	auto Para = [&](const FText& T, const FTextBlockStyle& Style, float Top)
	{
		Body->AddSlot().AutoHeight().Padding(0, Top, 0, 0)
		[
			SNew(STextBlock).Text(T).AutoWrapText(true).TextStyle(&Style)
		];
	};
	const FTextBlockStyle& Normal = FAppStyle::Get().GetWidgetStyle<FTextBlockStyle>("NormalText");
	const FTextBlockStyle& Small = FAppStyle::Get().GetWidgetStyle<FTextBlockStyle>("SmallText");
	Para(Key(TEXT("consent_data")), Normal, 0);
	// Claude Code runs on the user's subscription: plan limits, no per-build charge (consent_cost_plan).
	// consent_cost (a per-build estimate) is for pay-per-use providers.
	Para(Key(Provider == TEXT("claude") ? TEXT("consent_cost_plan") : TEXT("consent_cost")), Normal, 10);
	Para(Key(TEXT("consent_quality")), Normal, 10);
	Para(Key(TEXT("consent_local")), Normal, 10);
	Para(Key(TEXT("consent_change")), Small, 14);

	TSharedRef<SCustomDialog> Dialog = SNew(SCustomDialog)
		.Title(Key(TEXT("consent_title")))
		.Content()[ SNew(SBox).WidthOverride(480.f)[ Body ] ]
		.Buttons({ SCustomDialog::FButton(Key(TEXT("consent_use"))), SCustomDialog::FButton(Key(TEXT("consent_stay"))) });
	const int32 Pressed = Dialog->ShowModal();
	const FString Choice = Pressed == 0 ? TEXT("use") : TEXT("stay");   // closing the window counts as "Stay local"
	SetCloudConsent(Provider, Choice);
	return Choice;
}
