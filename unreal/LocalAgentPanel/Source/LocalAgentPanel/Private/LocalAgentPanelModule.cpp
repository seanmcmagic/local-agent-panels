#include "Modules/ModuleManager.h"
#include "Framework/Application/SlateApplication.h"
#include "Framework/Docking/TabManager.h"
#include "Framework/Docking/LayoutExtender.h"
#include "Widgets/Docking/SDockTab.h"
#include "WorkspaceMenuStructure.h"
#include "WorkspaceMenuStructureModule.h"
#include "LevelEditor.h"
#include "Styling/AppStyle.h"
#include "SLocalAgentPanel.h"
#include "LocalAgentPanelLibrary.h"
#include "FrameServer.h"

static const FName LocalAgentTabName(TEXT("LocalAgentPanel"));

/**
 * The tab lives in the level editor's tab manager so it can dock into the level editor layout.
 * Default spot: the LEFT column (the stack that holds Place Actors), open on first run. Sean, 2026-12-18:
 * chat panels go on the left. The layout extension only adds the tab when the saved layout does not
 * already have it, so wherever the user later moves or closes it is kept.
 */
class FLocalAgentPanelModule : public IModuleInterface
{
public:
	virtual void StartupModule() override
	{
		// Headless runs (commandlets) have no tabs to host the panel; the Python agent still works there.
		if (IsRunningCommandlet() || !FSlateApplication::IsInitialized())
		{
			return;
		}
		FLevelEditorModule& LE = FModuleManager::LoadModuleChecked<FLevelEditorModule>("LevelEditor");
		LayoutHandle = LE.OnRegisterLayoutExtensions().AddLambda([](FLayoutExtender& Extender)
		{
			Extender.ExtendLayout(LevelEditorTabIds::PlacementBrowser, ELayoutExtensionPosition::Before,
				FTabManager::FTab(LocalAgentTabName, ETabState::OpenedTab));
		});
		TabManagerHandle = LE.OnTabManagerChanged().AddRaw(this, &FLocalAgentPanelModule::RegisterSpawner);
		if (LE.GetLevelEditorTabManager().IsValid())
		{
			RegisterSpawner();
		}
		FLapFrameServer::Start();   // read-only viewport frames for the ComfyUI panel's watch window
		bRegistered = true;
	}

	void RegisterSpawner()
	{
		FLevelEditorModule& LE = FModuleManager::GetModuleChecked<FLevelEditorModule>("LevelEditor");
		TSharedPtr<FTabManager> TM = LE.GetLevelEditorTabManager();
		if (!TM.IsValid() || TM->HasTabSpawner(LocalAgentTabName))
		{
			return;
		}
		TM->RegisterTabSpawner(LocalAgentTabName, FOnSpawnTab::CreateLambda([](const FSpawnTabArgs&)
			{
				return SNew(SDockTab).TabRole(ETabRole::PanelTab)[SNew(SLocalAgentPanel)];
			}))
			.SetDisplayName(NSLOCTEXT("LocalAgentPanel", "TabTitle", "Unreal Local MCP Panel"))
			.SetTooltipText(NSLOCTEXT("LocalAgentPanel", "TabTip", "Chat with a local model that edits this level"))
			.SetIcon(FSlateIcon(FAppStyle::GetAppStyleSetName(), "Icons.Comment"))
			.SetGroup(WorkspaceMenu::GetMenuStructure().GetToolsCategory());
	}

	virtual void ShutdownModule() override
	{
		if (!bRegistered)
		{
			return;
		}
		FLapFrameServer::Stop();
		if (FLevelEditorModule* LE = FModuleManager::GetModulePtr<FLevelEditorModule>("LevelEditor"))
		{
			LE->OnRegisterLayoutExtensions().Remove(LayoutHandle);
			LE->OnTabManagerChanged().Remove(TabManagerHandle);
			if (TSharedPtr<FTabManager> TM = LE->GetLevelEditorTabManager())
			{
				TM->UnregisterTabSpawner(LocalAgentTabName);
			}
		}
	}

private:
	bool bRegistered = false;
	FDelegateHandle LayoutHandle, TabManagerHandle;
};

IMPLEMENT_MODULE(FLocalAgentPanelModule, LocalAgentPanel)

bool ULocalAgentPanelLibrary::OpenPanel()
{
	if (IsRunningCommandlet() || !FSlateApplication::IsInitialized())
	{
		return false;
	}
	FLevelEditorModule& LE = FModuleManager::GetModuleChecked<FLevelEditorModule>("LevelEditor");
	TSharedPtr<FTabManager> TM = LE.GetLevelEditorTabManager();
	return TM.IsValid() && TM->TryInvokeTab(LocalAgentTabName).IsValid();
}
