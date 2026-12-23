using UnrealBuildTool;

public class LocalAgentPanel : ModuleRules
{
	public LocalAgentPanel(ReadOnlyTargetRules Target) : base(Target)
	{
		PCHUsage = PCHUsageMode.UseExplicitOrSharedPCHs;
		PublicDependencyModuleNames.AddRange(new string[] { "Core", "CoreUObject", "Engine", "DeveloperSettings" });
		PrivateDependencyModuleNames.AddRange(new string[] {
			"Slate", "SlateCore", "InputCore", "UnrealEd", "ToolMenus", "WorkspaceMenuStructure",
			"UMG", "RenderCore", "Projects", "Json", "LevelEditor", "Settings", "HTTPServer", "ImageCore", "PythonScriptPlugin", "ToolWidgets",
			"DesktopPlatform", "ApplicationCore"   // the attach button's file dialog, the clipboard's text
		});
	}
}
