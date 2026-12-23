#pragma once

#include "CoreMinimal.h"
#include "Kismet/BlueprintFunctionLibrary.h"
#include "LocalAgentPanelLibrary.generated.h"

/** The bridge between the Slate tab (C++) and the agent (Python). Game thread only. */
UCLASS()
class LOCALAGENTPANEL_API ULocalAgentPanelLibrary : public UBlueprintFunctionLibrary
{
	GENERATED_BODY()
public:
	/** Add a chat row. Kind: you | agent | tool | error | info | image. ImagePath is a PNG for kind=image. */
	UFUNCTION(BlueprintCallable, Category = "LocalAgentPanel")
	static void AppendMessage(const FString& Kind, const FString& Text, const FString& ImagePath);

	UFUNCTION(BlueprintCallable, Category = "LocalAgentPanel")
	static void ClearMessages();

	UFUNCTION(BlueprintCallable, Category = "LocalAgentPanel")
	static void SetBusy(bool bBusy);

	/** Status: connected | offline | checking. */
	UFUNCTION(BlueprintCallable, Category = "LocalAgentPanel")
	static void SetStatus(const FString& Status, const FString& Model);

	/** The pictures waiting in the composer (file paths) and a note about them ("" = none). */
	UFUNCTION(BlueprintCallable, Category = "LocalAgentPanel")
	static void SetAttachments(const TArray<FString>& Paths, const FString& Note);

	/** First-run screen content (JSON from local_agent_panel.setup_model); "{}" = the normal empty chat. */
	UFUNCTION(BlueprintCallable, Category = "LocalAgentPanel")
	static void SetSetup(const FString& Json);

	/** Next command from the UI ("send:<text>", "stop", "new"), or empty. */
	UFUNCTION(BlueprintCallable, Category = "LocalAgentPanel")
	static FString TakeCommand();

	UFUNCTION(BlueprintCallable, Category = "LocalAgentPanel")
	static void PushCommand(const FString& Command);

	/** True when a real editor UI exists (not a commandlet). */
	UFUNCTION(BlueprintCallable, Category = "LocalAgentPanel")
	static bool IsInteractive();

	/** Finish pending shader/asset compilation and flush the render thread (so a capture is not black). */
	UFUNCTION(BlueprintCallable, Category = "LocalAgentPanel")
	static void FinishCompilation();

	/** Tick the editor world for about Seconds (at most 600 ticks), as PCG's own commandlet builder does, so async editor
	 *  work such as PCG generation can finish in a headless commandlet. Returns the number of ticks. Tests only: a live
	 *  editor ticks by itself. */
	UFUNCTION(BlueprintCallable, Category = "LocalAgentPanel")
	static int32 PumpEngine(float Seconds);

	/** Draw the panel widget offscreen into a PNG (no window needed). False if Slate rendering is unavailable. */
	UFUNCTION(BlueprintCallable, Category = "LocalAgentPanel")
	static bool RenderPanelToPng(const FString& Path, int32 Width, int32 Height);

	/** Context used / window size in tokens, for the composer's ring. */
	UFUNCTION(BlueprintCallable, Category = "LocalAgentPanel")
	static void SetContext(int32 Used, int32 Size);

	/** Open (or focus) the Unreal Local MCP Panel tab in the level editor. False headless. */
	UFUNCTION(BlueprintCallable, Category = "LocalAgentPanel")
	static bool OpenPanel();

	/** Screenshot the whole editor window (Slate's own render, no screen grab) to a PNG. False headless. */
	UFUNCTION(BlueprintCallable, Category = "LocalAgentPanel")
	static bool ScreenshotEditorToPng(const FString& Path);

	/** Video frame: the editor window as Slate draws it, scaled to at most MaxWidth, saved as an uncompressed BMP (fast). */
	UFUNCTION(BlueprintCallable, Category = "LocalAgentPanel")
	static bool CaptureEditorFrame(const FString& Path, int32 MaxWidth);

	/** The chat as JSON (tests). */
	UFUNCTION(BlueprintCallable, Category = "LocalAgentPanel")
	static FString GetMessagesJson();

	/** Turn the level viewports' "realtime off while the local model works" override on or off. Returns how many changed. */
	UFUNCTION(BlueprintCallable, Category = "LocalAgentPanel")
	static int32 SetAgentRealtimeOverride(bool bPause);

	/** The stored consent for a cloud provider ("claude") as JSON {provider, choice, at}, or "" if never asked. */
	UFUNCTION(BlueprintCallable, Category = "LocalAgentPanel")
	static FString GetCloudConsentJson(const FString& Provider);

	/** Show the cloud consent card (modal; interactive editor only). Stores and returns "use" or "stay"; "" if it can't be shown. */
	UFUNCTION(BlueprintCallable, Category = "LocalAgentPanel")
	static FString ShowCloudConsent(const FString& Provider);

	/** Store a consent answer without the card (scripted tests only; the card is the normal route). An empty Choice forgets it. */
	UFUNCTION(BlueprintCallable, Category = "LocalAgentPanel")
	static void SetCloudConsent(const FString& Provider, const FString& Choice);
};
