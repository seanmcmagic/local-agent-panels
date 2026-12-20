#include "LocalAgentPanelSettings.h"
#include "LocalAgentPanelLibrary.h"
#include "Interfaces/IPluginManager.h"
#include "Misc/FileHelper.h"
#include "Misc/Paths.h"
#include "Dom/JsonObject.h"
#include "Serialization/JsonSerializer.h"

// The plugin's synced copy of shared/agent-core/model-profiles.json (unreal/tools/sync_agent_core.py).
static TSharedPtr<FJsonObject> LoadModelProfiles()
{
	TSharedPtr<IPlugin> P = IPluginManager::Get().FindPlugin(TEXT("LocalAgentPanel"));
	FString Text;
	if (!P.IsValid() || !FFileHelper::LoadFileToString(Text, *FPaths::Combine(P->GetContentDir(), TEXT("Python/agent_core/model-profiles.json"))))
	{
		return nullptr;
	}
	TSharedPtr<FJsonObject> J;
	TSharedRef<TJsonReader<>> R = TJsonReaderFactory<>::Create(Text);
	return FJsonSerializer::Deserialize(R, J) ? J : nullptr;
}

TArray<FString> ULocalAgentPanelSettings::GetModelProfileOptions() const
{
	TArray<FString> Out;
	if (TSharedPtr<FJsonObject> J = LoadModelProfiles())
	{
		const TArray<TSharedPtr<FJsonValue>>* Models = nullptr;
		if (J->TryGetArrayField(TEXT("models"), Models))
		{
			for (const TSharedPtr<FJsonValue>& V : *Models)
			{
				const TSharedPtr<FJsonObject>* M = nullptr;
				FString Id;
				if (V->TryGetObject(M) && (*M)->TryGetStringField(TEXT("id"), Id))
				{
					Out.Add(Id);
				}
			}
		}
	}
	Out.Add(TEXT("custom"));
	return Out;
}

#if WITH_EDITOR
void ULocalAgentPanelSettings::SaveBackendOnly()
{
	// Write only Backend: SaveConfig() would also write any setting a script changed in memory (MEASURED: a test's
	// temporary ServerUrl reached the ini that way, because Python's set_editor_property runs this same hook).
	if (FProperty* Prop = GetClass()->FindPropertyByName(GET_MEMBER_NAME_CHECKED(ULocalAgentPanelSettings, Backend)))
	{
		UpdateSinglePropertyInConfigFile(Prop, GetClass()->GetConfigName());
	}
}

bool ULocalAgentPanelSettings::ApplyModelProfile(const FString& Id)
{
	TSharedPtr<FJsonObject> J = LoadModelProfiles();
	const TArray<TSharedPtr<FJsonValue>>* Models = nullptr;
	if (!J.IsValid() || !J->TryGetArrayField(TEXT("models"), Models))
	{
		return false;
	}
	for (const TSharedPtr<FJsonValue>& V : *Models)
	{
		const TSharedPtr<FJsonObject>* M = nullptr;
		FString MId;
		int32 Port = 0;
		if (!V->TryGetObject(M) || !(*M)->TryGetStringField(TEXT("id"), MId) || MId != Id || !(*M)->TryGetNumberField(TEXT("port"), Port))
		{
			continue;
		}
		ServerUrl = FString::Printf(TEXT("http://127.0.0.1:%d/v1"), Port);
		FString Preset;
		if (!(*M)->TryGetStringField(TEXT("default_preset"), Preset))
		{
			J->TryGetStringField(TEXT("default_preset"), Preset);
		}
		Preset = Preset.ToLower();
		ContextSize = Preset == TEXT("small") ? ELocalAgentContext::Small
			: Preset == TEXT("large") ? ELocalAgentContext::Large
			: Preset == TEXT("max") ? ELocalAgentContext::Max
			: ELocalAgentContext::Medium;
		return true;
	}
	return false;
}

void ULocalAgentPanelSettings::PostEditChangeProperty(FPropertyChangedEvent& Event)
{
	Super::PostEditChangeProperty(Event);
	const FName Changed = Event.GetPropertyName();
	if (Changed == GET_MEMBER_NAME_CHECKED(ULocalAgentPanelSettings, ModelProfile))
	{
		if (ModelProfile != TEXT("custom") && !ApplyModelProfile(ModelProfile))
		{
			ModelProfile = TEXT("custom");
		}
		// No save here: Editor Preferences saves what a person edits; a script's change (a test's server) stays in memory.
		return;
	}
	if (Changed == GET_MEMBER_NAME_CHECKED(ULocalAgentPanelSettings, ServerUrl))
	{
		// A typed URL that isn't the chosen profile's port means "custom" (the profile's numbers no longer apply).
		const FString Typed = ServerUrl;
		const ELocalAgentContext KeptContext = ContextSize;   // checking the profile must not change Context Size
		if (ModelProfile != TEXT("custom") && !(ApplyModelProfile(ModelProfile) && ServerUrl == Typed))
		{
			ModelProfile = TEXT("custom");
		}
		ServerUrl = Typed;
		ContextSize = KeptContext;
		// No save here: Editor Preferences saves what a person edits; a script's change (a test's server) stays in memory.
		return;
	}
	if (Changed != GET_MEMBER_NAME_CHECKED(ULocalAgentPanelSettings, Backend))
	{
		return;
	}
	if (Backend != ELocalAgentBackend::Claude)
	{
		SaveBackendOnly();
		return;
	}
	// The consent card, once per provider: a stored "use" switches silently; no answer or "stay" shows the card.
	FString Choice;
	for (const FLocalAgentConsent& C : CloudConsent)
	{
		if (C.Provider == TEXT("claude"))
		{
			Choice = C.Choice;
		}
	}
	if (Choice != TEXT("use"))
	{
		Choice = ULocalAgentPanelLibrary::ShowCloudConsent(TEXT("claude"));
	}
	if (Choice != TEXT("use"))
	{
		Backend = ELocalAgentBackend::Local;   // "Stay local" (or the card couldn't be shown)
	}
	SaveBackendOnly();
}
#endif
