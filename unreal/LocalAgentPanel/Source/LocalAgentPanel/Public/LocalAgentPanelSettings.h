#pragma once

#include "CoreMinimal.h"
#include "Engine/DeveloperSettings.h"
#include "LocalAgentPanelSettings.generated.h"

/** Who drives the panel. Every backend uses the same Unreal tools (the cloud ones reach them over a localhost MCP endpoint). */
/** Working context budget (shared/agent-core presets). The panel compacts the chat at 75% of it. */
UENUM()
enum class ELocalAgentContext : uint8
{
	Small UMETA(DisplayName = "Small (32K)"),
	Medium UMETA(DisplayName = "Medium (64K, default: room for a whole build, keeps VRAM for the viewport)"),
	Large UMETA(DisplayName = "Large (128K)"),
	Max UMETA(DisplayName = "Max (whatever the server was started with)")
};

UENUM()
enum class ELocalAgentBackend : uint8
{
	Local  UMETA(DisplayName = "Local model (Strata / OpenAI-compatible server)"),
	Claude UMETA(DisplayName = "Claude Code (your subscription, runs in the cloud: no GPU)"),
};

/** The user's answer to the cloud consent card (shared/agent-core README, "Cloud consent card"), one per provider. */
USTRUCT(BlueprintType)
struct FLocalAgentConsent
{
	GENERATED_BODY()

	UPROPERTY(Config, VisibleAnywhere, BlueprintReadOnly, Category = "Consent")
	FString Provider;   // "claude"

	UPROPERTY(Config, VisibleAnywhere, BlueprintReadOnly, Category = "Consent")
	FString Choice;     // "use" | "stay"

	UPROPERTY(Config, VisibleAnywhere, BlueprintReadOnly, Category = "Consent")
	FString At;         // ISO time
};

/** Editor Preferences > Plugins > Unreal Local MCP Panel. Read by the Python agent. */
UCLASS(Config = EditorPerProjectUserSettings, meta = (DisplayName = "Unreal Local MCP Panel"))
class LOCALAGENTPANEL_API ULocalAgentPanelSettings : public UDeveloperSettings
{
	GENERATED_BODY()
public:
	ULocalAgentPanelSettings() { CategoryName = TEXT("Plugins"); }

	/** Which agent drives the panel. Claude Code runs `claude -p` against this editor's own MCP endpoint, so it does not use the GPU. */
	UPROPERTY(Config, EditAnywhere, BlueprintReadOnly, Category = "Agent backend")
	ELocalAgentBackend Backend = ELocalAgentBackend::Local;

	/** Your answers to the cloud consent card. Switching Backend to a cloud provider shows the card again unless you chose "Use" before. */
	UPROPERTY(Config, VisibleAnywhere, BlueprintReadOnly, Category = "Agent backend")
	TArray<FLocalAgentConsent> CloudConsent;

	/** Claude model for the Claude Code backend (e.g. sonnet, opus). Blank = Claude Code's default. */
	UPROPERTY(Config, EditAnywhere, BlueprintReadOnly, Category = "Agent backend")
	FString ClaudeModel;

	/** A local model measured on this PC (shared/agent-core/model-profiles.json: speed and the video memory it leaves the viewport).
	 *  Picking one points Server URL at its port and sets Context Size; start the model first with its script in Models\start.
	 *  "custom" uses Server URL as you typed it. */
	UPROPERTY(Config, EditAnywhere, BlueprintReadOnly, Category = "Model", meta = (GetOptions = "GetModelProfileOptions", DisplayName = "Model profile (tuned for this PC)"))
	FString ModelProfile = TEXT("qwen4-sc117-abl-iq3xxs");

	/** The profile ids in model-profiles.json, then "custom" (the Model profile drop-down). */
	UFUNCTION(BlueprintCallable, Category = "Unreal Local MCP Panel")
	TArray<FString> GetModelProfileOptions() const;

	/** OpenAI-compatible base URL (ends in /v1). Strata is http://127.0.0.1:8080/v1. */
	UPROPERTY(Config, EditAnywhere, BlueprintReadOnly, Category = "Model")
	FString ServerUrl = TEXT("http://127.0.0.1:8080/v1");

	/** Let the model think before answering (slower, better plans). */
	UPROPERTY(Config, EditAnywhere, BlueprintReadOnly, Category = "Model")
	bool bThinking = false;

	UPROPERTY(Config, EditAnywhere, BlueprintReadOnly, Category = "Model", meta = (ClampMin = "0.0", ClampMax = "2.0"))
	float Temperature = 0.6f;

	/** Tool rounds per request. Long builds need many; auto-compaction keeps the context inside the budget. */
	UPROPERTY(Config, EditAnywhere, BlueprintReadOnly, Category = "Model", meta = (ClampMin = "1", ClampMax = "1000"))
	int32 MaxToolRounds = 200;

	/** Context the panel lets the chat grow to before compacting it (never more than the server's own window). */
	UPROPERTY(Config, EditAnywhere, BlueprintReadOnly, Category = "Model")
	ELocalAgentContext ContextSize = ELocalAgentContext::Medium;

	/** While a LOCAL model works, stop the level viewport redrawing every frame (it redraws when the scene changes).
	 *  A continuously rendering viewport beside the model on one GPU slowed decode several times (shared LESSONS.md #7). */
	UPROPERTY(Config, EditAnywhere, BlueprintReadOnly, Category = "Model")
	bool bPauseViewportWhileLocalModelWorks = true;

	/** Let run_python reach outside the editor (processes, network, file deletion). Off by default. */
	UPROPERTY(Config, EditAnywhere, BlueprintReadOnly, Category = "Safety")
	bool bAllowSystemAccess = false;

#if WITH_EDITOR
	virtual void PostEditChangeProperty(FPropertyChangedEvent& Event) override;
	void SaveBackendOnly();
	/** Point ServerUrl and ContextSize at the named profile. False if the profile isn't in model-profiles.json. */
	bool ApplyModelProfile(const FString& Id);
#endif
};
