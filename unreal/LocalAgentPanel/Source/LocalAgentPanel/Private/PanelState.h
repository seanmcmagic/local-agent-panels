#pragma once

#include "CoreMinimal.h"

struct FPanelMessage
{
	FString Kind;
	FString Text;
	FString ImagePath;
};

/** Shared, game-thread-only state of the panel. */
struct FPanelState
{
	TArray<FPanelMessage> Messages;
	TArray<FString> Commands;
	FString Status = TEXT("checking");
	FString Model;
	bool bBusy = false;
	int32 ContextUsed = 0;
	int32 ContextSize = 0;
	int32 Revision = 0;
	/** First-run "Connect a model" content from Python (JSON, every sentence filled in): {} normal, {"looking"},
	 *  {"found"} or the full setup screen. Drawn by SLocalAgentPanel::MakeSetupState. */
	FString SetupJson;

	static FPanelState& Get()
	{
		static FPanelState S;
		return S;
	}
	void Touch() { ++Revision; }
};
