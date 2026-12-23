#pragma once

#include "CoreMinimal.h"
#include "Widgets/SCompoundWidget.h"
#include "Widgets/SLeafWidget.h"
#include "Brushes/SlateRoundedBoxBrush.h"
#include "Styling/SlateTypes.h"
#include "UObject/StrongObjectPtr.h"

class SScrollBox;
class SMultiLineEditableTextBox;
class UTexture2D;

/** The composer's context ring: a faint full circle plus an arc for the share of the context window used. */
class SContextRing : public SLeafWidget
{
public:
	SLATE_BEGIN_ARGS(SContextRing) {}
		SLATE_ATTRIBUTE(float, Fraction)
	SLATE_END_ARGS()

	void Construct(const FArguments& InArgs) { Fraction = InArgs._Fraction; }
	virtual FVector2D ComputeDesiredSize(float) const override { return FVector2D(18, 18); }
	virtual int32 OnPaint(const FPaintArgs&, const FGeometry& G, const FSlateRect&, FSlateWindowElementList& Out,
		int32 Layer, const FWidgetStyle&, bool) const override;

private:
	TAttribute<float> Fraction;
};

/**
 * The chat tab, laid out like the ComfyUI MCP panel (and the approved Unity panel):
 * header (title, status pill, new chat, settings), chat (blue-tinted user bubbles, plain agent text,
 * activity rows, image thumbnails, example cards when empty), and one rounded composer with the input on top
 * and the buttons inside the bar: context ring + %, model chip, action icons, blue send / red stop.
 * Icons are PrimeIcons (Resources/Fonts/primeicons.ttf), the icon font the ComfyUI MCP panel uses.
 */
class SLocalAgentPanel : public SCompoundWidget
{
public:
	SLATE_BEGIN_ARGS(SLocalAgentPanel) {}
	SLATE_END_ARGS()

	SLocalAgentPanel();
	void Construct(const FArguments& InArgs);
	void RebuildNow();

private:
	EActiveTimerReturnType Poll(double, float);
	/** Narrow-dock rule from the shared look spec: words drop below 400 / 330 px, controls stay. */
	float PanelWidth() const { return GetCachedGeometry().GetLocalSize().X; }
	TSharedRef<SWidget> MakeRow(int32 Index);
	TSharedRef<SWidget> MakeEmptyState();
	/** First-run "Connect a model" screen, same steps, words and order as the other three panels. */
	TSharedRef<SWidget> MakeSetupState(const TSharedPtr<class FJsonObject>& J);
	bool bTipsOpen = false;
	TSharedRef<SWidget> MakeIconButton(TCHAR Glyph, const FText& Tip, TFunction<FReply()> OnClick);
	FReply Send(const FString& Text);
	FReply OnSendOrStop();
	FReply OnKey(const FGeometry&, const FKeyEvent&);
	/** Pictures for the next message: the attach button's file dialog, the chips above the input, dropped files. */
	FReply OnAttach();
	void RebuildTray();
	virtual FReply OnDragOver(const FGeometry& Geometry, const FDragDropEvent& Event) override;
	virtual FReply OnDrop(const FGeometry& Geometry, const FDragDropEvent& Event) override;
	TSharedPtr<class SWrapBox> Tray;
	TSharedPtr<class STextBlock> TrayNote;
	const FSlateBrush* ImageBrush(const FString& Path);

	TSharedPtr<SScrollBox> Chat;
	TSharedPtr<SMultiLineEditableTextBox> Input;
	int32 SeenRevision = -1;

	FSlateRoundedBoxBrush BgBrush, TintBrush, CardBrush, CardHover, ActBrush, ActErrBrush, ComposerBrush, ComposerFocus, PillBrush,
		DotBrush, HoverBrush, SendBrush, SendHover, StopBrush, StopHover;
	FSlateNoResource NoBrush;
	FButtonStyle IconStyle, PillStyle, ChipStyle, CardStyle, SendStyle, StopStyle, LinkStyle, CheckStyle, PlainStyle;
	FSlateRoundedBoxBrush SetupCard, SetupCardMine, LinkBrush;
	FEditableTextBoxStyle InputStyle;
	TMap<FString, TSharedPtr<FSlateBrush>> Brushes;
	TArray<TStrongObjectPtr<UTexture2D>> Textures;
};
