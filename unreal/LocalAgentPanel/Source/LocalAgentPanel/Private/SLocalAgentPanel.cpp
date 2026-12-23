#include "SLocalAgentPanel.h"
#include "PanelState.h"
#include "LocalAgentPanelSettings.h"

#include "Framework/Application/SlateApplication.h"
#include "Widgets/SBoxPanel.h"
#include "Widgets/Layout/SWrapBox.h"
#include "Widgets/SOverlay.h"
#include "Widgets/Layout/SBorder.h"
#include "Widgets/Layout/SBox.h"
#include "Widgets/Layout/SScrollBox.h"
#include "Widgets/Layout/SSpacer.h"
#include "Widgets/Text/STextBlock.h"
#include "Widgets/Input/SButton.h"
#include "Widgets/Input/SMultiLineEditableTextBox.h"
#include "Widgets/Images/SImage.h"
#include "Styling/AppStyle.h"
#include "Styling/CoreStyle.h"
#include "Rendering/DrawElements.h"
#include "Engine/Texture2D.h"
#include "ImageUtils.h"
#include "Misc/Paths.h"
#include "Internationalization/Regex.h"
#include "ISettingsModule.h"
#include "Modules/ModuleManager.h"
#include "Interfaces/IPluginManager.h"
#include "Fonts/CompositeFont.h"
#include "Dom/JsonObject.h"
#include "Serialization/JsonReader.h"
#include "Serialization/JsonSerializer.h"
#include "Widgets/Layout/SScaleBox.h"
#include "Input/DragAndDrop.h"
#include "DesktopPlatformModule.h"
#include "IDesktopPlatform.h"
#include "HAL/PlatformApplicationMisc.h"
#if PLATFORM_WINDOWS
#include "Windows/AllowWindowsPlatformTypes.h"
#include <windows.h>
#include "Windows/HideWindowsPlatformTypes.h"
#endif
#include "HAL/PlatformProcess.h"

#define LOCTEXT_NAMESPACE "LocalAgentPanel"

namespace LAP
{
	static FLinearColor Hex(uint32 RGB) { return FLinearColor::FromSRGBColor(FColor((RGB >> 16) & 0xFF, (RGB >> 8) & 0xFF, RGB & 0xFF)); }

	// The ComfyUI agent panel palette (panel-styles.js: base #18181b, ink #fafafa, blue #3985ee), as in the Unity panel.
	static const FLinearColor Bg = Hex(0x18181b), Surface = Hex(0x232325), Hover = Hex(0x2e2e30), Line = Hex(0x383839),
		ComposerLine = Hex(0x52525b), Text = Hex(0xfafafa), Text2 = Hex(0xe4e4e7), Muted = Hex(0xb4b4b5),
		Blue = Hex(0x3985ee), Tint = Hex(0x1c2637), SendBlue = Hex(0x2563d9), SendBlueHi = Hex(0x3274e6),
		StopRed = Hex(0xdc3c3c), StopRedHi = Hex(0xe85252), AccentInk = Hex(0x86b4f3),
		Good = Hex(0x65c5a2), Bad = Hex(0xf47c7c), Warn = Hex(0xf5b45a),
		ErrBg = Hex(0x2c1f21);   // color-mix(error 9%, base), as .cmcp-activity.error

	static FSlateFontInfo Font(int32 Size, const char* Weight = "Regular") { return FCoreStyle::GetDefaultFontStyle(Weight, Size); }

	// PrimeIcons codepoints (from the ComfyUI frontend's primeicons CSS), the same icons the ComfyUI MCP panel uses.
	namespace Ico
	{
		constexpr TCHAR Send = 0xe9ca, Plus = 0xe90d, Cog = 0xe94a, AngleDown = 0xe930, Check = 0xe909, List = 0xe967,
			PlusCircle = 0xe90e, ArrowsAlt = 0xe9f0, Palette = 0xe995, MinusCircle = 0xe910, Bolt = 0xe9db, Eye = 0xe966,
			InfoCircle = 0xe924, Warn = 0xe922, StopCircle = 0xe9d2, Sparkles = 0xea31, ArrowUpRight = 0xe9d4,
			Image = 0xe972, Sun = 0xe9c8, Search = 0xe908, Link = 0xe9c1, ExternalLink = 0xe93c, Refresh = 0xe938,
			Play = 0xe9b3, AngleRight = 0xe932;
	}

	/** PrimeIcons as a Slate font, loaded once from the plugin's Resources/Fonts. */
	static FSlateFontInfo IconFont(int32 Size)
	{
		static TSharedPtr<FStandaloneCompositeFont> Composite;
		if (!Composite.IsValid())
		{
			FString Path;
			if (TSharedPtr<IPlugin> Plugin = IPluginManager::Get().FindPlugin(TEXT("LocalAgentPanel")))
			{
				Path = FPaths::ConvertRelativePathToFull(Plugin->GetBaseDir() / TEXT("Resources/Fonts/primeicons.ttf"));
			}
			Composite = MakeShared<FStandaloneCompositeFont>(TEXT("PrimeIcons"), Path, EFontHinting::Default, EFontLoadingPolicy::LazyLoad);
		}
		return FSlateFontInfo(Composite, Size);
	}

	static TSharedRef<STextBlock> Glyph(TCHAR Code, int32 Size, const FLinearColor& Color)
	{
		return SNew(STextBlock).Font(IconFont(Size)).ColorAndOpacity(Color).Text(FText::FromString(FString::Chr(Code)));
	}

	/** Activity-row icon per tool, picked the way the ComfyUI panel picks them (list, add, move, colour, remove, look...). */
	static TCHAR ToolIcon(const FString& Tool)
	{
		if (Tool == TEXT("list_actors")) return Ico::List;
		if (Tool == TEXT("spawn_actor")) return Ico::PlusCircle;
		if (Tool == TEXT("set_transform")) return Ico::ArrowsAlt;
		if (Tool == TEXT("set_material")) return Ico::Palette;
		if (Tool == TEXT("delete_actors")) return Ico::MinusCircle;
		if (Tool == TEXT("look")) return Ico::Eye;
		if (Tool == TEXT("read_log")) return Ico::InfoCircle;
		return Ico::Bolt;   // run_python and anything else: the panel's generic command icon
	}

	// Composer buttons: the quick actions live inside the chat bar, as in the ComfyUI panel.
	struct FAction { TCHAR Icon; const TCHAR* Tip; const TCHAR* Prompt; };
	static const FAction BarActions[] = {
		{ Ico::List,       TEXT("Scene: say what's here and what to improve"), TEXT("List what's in this level and tell me what you'd improve.") },
		{ Ico::Eye,        TEXT("Look at the level"),                        TEXT("Look at the level and describe what you see.") },
		{ Ico::InfoCircle, TEXT("Explain the output log"),                    TEXT("Read the output log. Report the error and warning counts and explain the first few errors.") },
	};

	// Empty-state example cards: icon + text + arrow-up-right; a click fills the composer (as in the ComfyUI panel).
	struct FExample { TCHAR Icon; const TCHAR* Text; };
	static const FExample Examples[] = {
		{ Ico::PlusCircle, TEXT("Spawn a cube on a floor and look") },
		{ Ico::Sun,        TEXT("Light this level: a sun, a sky light and an atmosphere if missing") },
		{ Ico::Palette,    TEXT("Give every static mesh one plain light-grey material") },
		{ Ico::Search,     TEXT("Tell me what's in this level and what you'd improve") },
	};

	/** "qwen4-35b-a3b-gsq-rco-iq3_xxs" -> "Qwen4 35B-A3B" (full id goes in the tooltip). */
	static FString ShortModel(const FString& Id)
	{
		if (Id.IsEmpty())
		{
			return TEXT("Local model");
		}
		TArray<FString> P;
		Id.Replace(TEXT(".gguf"), TEXT("")).ParseIntoArray(P, TEXT("-"));
		if (P.Num() == 0 || P[0].IsEmpty())
		{
			return Id;
		}
		FString Name = P[0].Left(1).ToUpper() + P[0].Mid(1);
		if (P.Num() > 1 && FRegexMatcher(FRegexPattern(TEXT("^\\d+(\\.\\d+)?[bBmM]$")), P[1]).FindNext())
		{
			Name += TEXT(" ") + P[1].ToUpper();
			if (P.Num() > 2 && FRegexMatcher(FRegexPattern(TEXT("^[aA]\\d+(\\.\\d+)?[bB]$")), P[2]).FindNext())
			{
				Name += TEXT("-") + P[2].ToUpper();
			}
		}
		return Name;
	}

	static float ContextFraction()
	{
		const FPanelState& S = FPanelState::Get();
		return S.ContextSize > 0 ? FMath::Clamp(float(S.ContextUsed) / float(S.ContextSize), 0.f, 1.f) : 0.f;
	}

	static void OpenSettings()
	{
		const ULocalAgentPanelSettings* Set = GetDefault<ULocalAgentPanelSettings>();
		if (ISettingsModule* SM = FModuleManager::GetModulePtr<ISettingsModule>("Settings"))
		{
			SM->ShowViewer(Set->GetContainerName(), Set->GetCategoryName(), Set->GetSectionName());
		}
	}
}

// ------------------------------------------------------------------------------------------ ring

int32 SContextRing::OnPaint(const FPaintArgs&, const FGeometry& G, const FSlateRect&, FSlateWindowElementList& Out,
	int32 Layer, const FWidgetStyle&, bool) const
{
	const FVector2f C(9.f, 9.f);
	const float R = 7.f;
	auto Arc = [&](float From, float To, int32 Segs)
	{
		TArray<FVector2f> Pts;
		for (int32 i = 0; i <= Segs; ++i)
		{
			const float A = FMath::DegreesToRadians(From + (To - From) * i / Segs);
			Pts.Add(C + FVector2f(FMath::Cos(A), FMath::Sin(A)) * R);
		}
		return Pts;
	};
	FSlateDrawElement::MakeLines(Out, Layer, G.ToPaintGeometry(), Arc(0.f, 360.f, 48), ESlateDrawEffect::None,
		LAP::Muted.CopyWithNewOpacity(0.35f), true, 2.f);
	const float F = Fraction.Get(0.f);
	if (F > 0.f)
	{
		const int32 Segs = FMath::Max(2, FMath::CeilToInt(48 * F));
		FSlateDrawElement::MakeLines(Out, Layer + 1, G.ToPaintGeometry(), Arc(-90.f, -90.f + 360.f * F, Segs),
			ESlateDrawEffect::None, LAP::AccentInk, true, 2.f);
	}
	return Layer + 1;
}

// ------------------------------------------------------------------------------------------ panel

SLocalAgentPanel::SLocalAgentPanel()
	: BgBrush(LAP::Bg, 0.f)
	, TintBrush(LAP::Tint, 10.f)
	, CardBrush(LAP::Surface, 10.f, LAP::Line, 1.f)
	, CardHover(LAP::Hover, 10.f, LAP::AccentInk, 1.f)
	, ActBrush(LAP::Surface, 10.f, LAP::Line, 1.f)
	, ActErrBrush(LAP::ErrBg, 10.f, LAP::Line, 1.f)
	, ComposerBrush(LAP::Surface, 12.f, LAP::ComposerLine, 1.f)
	, ComposerFocus(LAP::Surface, 12.f, LAP::Blue, 1.f)
	, PillBrush(LAP::Surface, 6.f)
	, DotBrush(FLinearColor::White, 3.5f)
	, HoverBrush(LAP::Hover, 6.f)
	, SendBrush(LAP::SendBlue, 10.f)
	, SendHover(LAP::SendBlueHi, 10.f)
	, StopBrush(LAP::StopRed, 10.f)
	, StopHover(LAP::StopRedHi, 10.f)
	, SetupCard(LAP::Surface, 10.f, LAP::Line, 1.f)
	, SetupCardMine(LAP::Surface, 10.f, LAP::AccentInk, 1.f)
	, LinkBrush(LAP::Surface, 8.f, LAP::Line, 1.f)
{
	LinkStyle = FButtonStyle().SetNormal(LinkBrush).SetHovered(CardHover).SetPressed(CardHover)
		.SetNormalPadding(FMargin(10, 5)).SetPressedPadding(FMargin(10, 5));
	CheckStyle = FButtonStyle().SetNormal(SendBrush).SetHovered(SendHover).SetPressed(SendBrush)
		.SetNormalPadding(FMargin(12, 7)).SetPressedPadding(FMargin(12, 7));
	PlainStyle = FButtonStyle().SetNormal(NoBrush).SetHovered(NoBrush).SetPressed(NoBrush)
		.SetNormalPadding(FMargin(0, 2)).SetPressedPadding(FMargin(0, 2));
	IconStyle = FButtonStyle().SetNormal(NoBrush).SetHovered(HoverBrush).SetPressed(HoverBrush)
		.SetNormalPadding(FMargin(7)).SetPressedPadding(FMargin(7));
	ChipStyle = FButtonStyle().SetNormal(NoBrush).SetHovered(HoverBrush).SetPressed(HoverBrush)
		.SetNormalPadding(FMargin(7, 6)).SetPressedPadding(FMargin(7, 6));
	CardStyle = FButtonStyle().SetNormal(CardBrush).SetHovered(CardHover).SetPressed(CardHover)
		.SetNormalPadding(FMargin(12, 10)).SetPressedPadding(FMargin(12, 10));
	SendStyle = FButtonStyle().SetNormal(SendBrush).SetHovered(SendHover).SetPressed(SendBrush)
		.SetNormalPadding(FMargin(7)).SetPressedPadding(FMargin(7));
	PillStyle = FButtonStyle().SetNormal(PillBrush).SetHovered(HoverBrush).SetPressed(HoverBrush)
		.SetNormalPadding(FMargin(8, 4)).SetPressedPadding(FMargin(8, 4));
	StopStyle = FButtonStyle().SetNormal(StopBrush).SetHovered(StopHover).SetPressed(StopBrush)
		.SetNormalPadding(FMargin(7)).SetPressedPadding(FMargin(7));

	FTextBlockStyle InputText = FTextBlockStyle().SetFont(LAP::Font(10)).SetColorAndOpacity(LAP::Text);
	InputStyle = FEditableTextBoxStyle()
		.SetBackgroundImageNormal(NoBrush).SetBackgroundImageHovered(NoBrush)
		.SetBackgroundImageFocused(NoBrush).SetBackgroundImageReadOnly(NoBrush)
		.SetTextStyle(InputText)
		.SetPadding(FMargin(11, 10, 11, 2))
		.SetForegroundColor(LAP::Text).SetFocusedForegroundColor(LAP::Text)
		.SetBackgroundColor(FLinearColor::Transparent);
}

TSharedRef<SWidget> SLocalAgentPanel::MakeIconButton(TCHAR Glyph, const FText& Tip, TFunction<FReply()> OnClick)
{
	return SNew(SButton).ButtonStyle(&IconStyle).ToolTipText(Tip)
		.OnClicked_Lambda([OnClick]() { return OnClick(); })
		[
			SNew(SBox).WidthOverride(16).HeightOverride(16).HAlign(HAlign_Center).VAlign(VAlign_Center)
			[
				LAP::Glyph(Glyph, 11, LAP::Muted)
			]
		];
}

// ---- pictures attached to a prompt. The rules (4 per message, 20 MB, shrink, the sentences) live in Python:
// Content/Python/agent_core/attachments.py, shared with the Blender panel. The tab only sends commands.
static bool IsPictureFile(const FString& Path)
{
	const FString Ext = FPaths::GetExtension(Path).ToLower();
	return Ext == TEXT("png") || Ext == TEXT("jpg") || Ext == TEXT("jpeg") || Ext == TEXT("webp") || Ext == TEXT("gif") || Ext == TEXT("bmp");
}

/** Slate reads only text from the clipboard, so ask Windows whether a picture or copied files are on it. */
static bool ClipboardHasPicture()
{
#if PLATFORM_WINDOWS
	return ::IsClipboardFormatAvailable(CF_DIB) || ::IsClipboardFormatAvailable(CF_BITMAP) || ::IsClipboardFormatAvailable(CF_HDROP);
#else
	return false;
#endif
}

FReply SLocalAgentPanel::OnAttach()
{
	IDesktopPlatform* Desktop = FDesktopPlatformModule::Get();
	TArray<FString> Files;
	if (Desktop && Desktop->OpenFileDialog(FSlateApplication::Get().FindBestParentWindowHandleForDialogs(AsShared()),
		TEXT("Attach a picture"), FString(), FString(), TEXT("Pictures|*.png;*.jpg;*.jpeg;*.webp;*.gif;*.bmp"),
		EFileDialogFlags::Multiple, Files))
	{
		for (const FString& F : Files)
		{
			FPanelState::Get().Commands.Add(TEXT("attach_file:") + FPaths::ConvertRelativePathToFull(F));
		}
	}
	return FReply::Handled();
}

FReply SLocalAgentPanel::OnDragOver(const FGeometry& Geometry, const FDragDropEvent& Event)
{
	const TSharedPtr<FExternalDragOperation> Op = Event.GetOperationAs<FExternalDragOperation>();
	return Op.IsValid() && Op->HasFiles() && Op->GetFiles().ContainsByPredicate(IsPictureFile) ? FReply::Handled() : FReply::Unhandled();
}

FReply SLocalAgentPanel::OnDrop(const FGeometry& Geometry, const FDragDropEvent& Event)
{
	const TSharedPtr<FExternalDragOperation> Op = Event.GetOperationAs<FExternalDragOperation>();
	if (!Op.IsValid() || !Op->HasFiles())
	{
		return FReply::Unhandled();
	}
	for (const FString& F : Op->GetFiles())
	{
		FPanelState::Get().Commands.Add(TEXT("attach_file:") + F);   // Python says so when it is not a picture
	}
	return FReply::Handled();
}

void SLocalAgentPanel::RebuildTray()
{
	if (!Tray.IsValid())
	{
		return;
	}
	Tray->ClearChildren();
	const TArray<FString>& Paths = FPanelState::Get().Attachments;
	for (int32 i = 0; i < Paths.Num(); ++i)
	{
		const FString Name = FPaths::GetCleanFilename(Paths[i]);
		TSharedRef<SHorizontalBox> Chip = SNew(SHorizontalBox);
		if (const FSlateBrush* B = ImageBrush(Paths[i]))
		{
			Chip->AddSlot().AutoWidth().VAlign(VAlign_Center)
			[
				SNew(SBox).WidthOverride(22).HeightOverride(22).Clipping(EWidgetClipping::ClipToBounds)
				[
					SNew(SScaleBox).Stretch(EStretch::ScaleToFill)[SNew(SImage).Image(B)]
				]
			];
		}
		Chip->AddSlot().AutoWidth().VAlign(VAlign_Center).Padding(6, 0, 2, 0)
		[
			SNew(SBox).MaxDesiredWidth(110)
			[
				SNew(STextBlock).Text(FText::FromString(Name)).Font(LAP::Font(8)).ColorAndOpacity(LAP::Text2)
				.OverflowPolicy(ETextOverflowPolicy::Ellipsis)
			]
		];
		Chip->AddSlot().AutoWidth().VAlign(VAlign_Center)
		[
			SNew(SButton).ButtonStyle(&IconStyle).ContentPadding(FMargin(4, 0))
			.ToolTipText(FText::FromString(TEXT("Remove ") + Name))
			.OnClicked_Lambda([i]() { FPanelState::Get().Commands.Add(FString::Printf(TEXT("attach_remove:%d"), i)); return FReply::Handled(); })
			[
				SNew(STextBlock).Text(FText::FromString(TEXT("\u00D7"))).Font(LAP::Font(10)).ColorAndOpacity(LAP::Muted)
			]
		];
		Tray->AddSlot().Padding(0, 0, 6, 4)
		[
			SNew(SBorder).BorderImage(&LinkBrush).Padding(FMargin(4, 3, 2, 3)).ToolTipText(FText::FromString(Name + TEXT(" (picture)")))[Chip]
		];
	}
	Tray->SetVisibility(Paths.Num() ? EVisibility::Visible : EVisibility::Collapsed);
	if (TrayNote.IsValid())
	{
		TrayNote->SetText(FText::FromString(FPanelState::Get().AttachNote));
		TrayNote->SetVisibility(FPanelState::Get().AttachNote.IsEmpty() ? EVisibility::Collapsed : EVisibility::Visible);
	}
}

void SLocalAgentPanel::Construct(const FArguments& InArgs)
{
	TSharedRef<SHorizontalBox> Bar = SNew(SHorizontalBox)
		// context ring + %
		+ SHorizontalBox::Slot().AutoWidth().VAlign(VAlign_Center).Padding(4, 0, 0, 0)
		[
			SNew(SContextRing).Fraction_Lambda([]() { return LAP::ContextFraction(); })
			// below 280 px the ring makes room, so the attach button and send both stay in the bar
			.Visibility_Lambda([this]() { return PanelWidth() < 280.f ? EVisibility::Collapsed : EVisibility::Visible; })
			.ToolTipText(LOCTEXT("CtxTip", "Context window used"))
		]
		+ SHorizontalBox::Slot().AutoWidth().VAlign(VAlign_Center).Padding(4, 0)
		[
			SNew(STextBlock).Font(LAP::Font(8)).ColorAndOpacity(LAP::Muted)
			.Visibility_Lambda([this]() { return PanelWidth() < 330.f ? EVisibility::Collapsed : EVisibility::Visible; })
			.Text_Lambda([]()
			{
				const FPanelState& S = FPanelState::Get();
				if (S.ContextUsed <= 0) return FText::FromString(TEXT("—"));
				if (S.ContextSize <= 0) return FText::FromString(FString::Printf(TEXT("%.1fk"), S.ContextUsed / 1000.f));
				return FText::FromString(FString::Printf(TEXT("%d%%"), FMath::Max(1, FMath::RoundToInt(LAP::ContextFraction() * 100))));
			})
			.ToolTipText_Lambda([]()
			{
				const FPanelState& S = FPanelState::Get();
				if (S.ContextUsed <= 0) return LOCTEXT("CtxTip2", "Context window used");
				return FText::FromString(S.ContextSize > 0
					? FString::Printf(TEXT("Context ~%s of %s tokens"), *FText::AsNumber(S.ContextUsed).ToString(), *FText::AsNumber(S.ContextSize).ToString())
					: FString::Printf(TEXT("%s tokens in context"), *FText::AsNumber(S.ContextUsed).ToString()));
			})
		]
		// model chip: name + mode + caret; opens the settings
		+ SHorizontalBox::Slot().FillWidth(1.f).MinWidth(24.f).MaxWidth(220.f).VAlign(VAlign_Center)
		[
			SNew(SButton).ButtonStyle(&ChipStyle).Clipping(EWidgetClipping::ClipToBounds)
			.ToolTipText_Lambda([]()
			{
				const FString& M = FPanelState::Get().Model;
				return FText::FromString((M.IsEmpty() ? FString() : M + TEXT(" — ")) + TEXT("model and settings"));
			})
			.OnClicked_Lambda([]() { LAP::OpenSettings(); return FReply::Handled(); })
			[
				SNew(SHorizontalBox)
				// the name gives way first (ellipsis) when the dock is narrow, so the bar's icons never sit on it
				+ SHorizontalBox::Slot().FillWidth(1.f).VAlign(VAlign_Center)
				[
					SNew(STextBlock).Font(LAP::Font(9, "Bold")).ColorAndOpacity(LAP::Text).OverflowPolicy(ETextOverflowPolicy::Ellipsis)
					.Text_Lambda([]() { return FText::FromString(LAP::ShortModel(FPanelState::Get().Model)); })
					.Visibility_Lambda([this]() { return PanelWidth() < 330.f ? EVisibility::Collapsed : EVisibility::Visible; })
				]
				+ SHorizontalBox::Slot().AutoWidth().VAlign(VAlign_Center).Padding(5, 0, 0, 0)
				[
					SNew(STextBlock).Font(LAP::Font(9)).ColorAndOpacity(LAP::Muted)
					.Text_Lambda([]()
					{
						const ULocalAgentPanelSettings* Set = GetDefault<ULocalAgentPanelSettings>();
						if (Set->Backend == ELocalAgentBackend::Claude) return LOCTEXT("Cloud", "cloud");
						return Set->bThinking ? LOCTEXT("Think", "thinking") : LOCTEXT("Fast", "fast");
					})
					.Visibility_Lambda([this]() { return PanelWidth() < 400.f ? EVisibility::Collapsed : EVisibility::Visible; })
				]
				+ SHorizontalBox::Slot().AutoWidth().VAlign(VAlign_Center).Padding(4, 0, 0, 0)
				[
					LAP::Glyph(LAP::Ico::AngleDown, 8, LAP::Muted)
				]
			]
		]
		+ SHorizontalBox::Slot().FillWidth(0.01f)[SNew(SSpacer)];

	Bar->AddSlot().AutoWidth().VAlign(VAlign_Center)
	[
		MakeIconButton(LAP::Ico::PlusCircle, LOCTEXT("AttachTip", "Attach a picture (or drop it here, or paste with Ctrl+V)"), [this]() { return OnAttach(); })
	];
	for (const LAP::FAction& A : LAP::BarActions)
	{
		const FString Prompt = A.Prompt;
		Bar->AddSlot().AutoWidth().VAlign(VAlign_Center)
		[
			MakeIconButton(A.Icon, FText::FromString(A.Tip), [this, Prompt]() { return Send(Prompt); })
		];
	}
	Bar->AddSlot().AutoWidth().VAlign(VAlign_Center).Padding(3, 0, 0, 0)
	[
		// blue send, which turns into a red stop while the agent works
		SNew(SOverlay)
		+ SOverlay::Slot()
		[
			SNew(SButton).ButtonStyle(&SendStyle).ToolTipText(LOCTEXT("Send", "Send (Enter)"))
			.Visibility_Lambda([]() { return FPanelState::Get().bBusy ? EVisibility::Collapsed : EVisibility::Visible; })
			.OnClicked(this, &SLocalAgentPanel::OnSendOrStop)
			[
				SNew(SBox).WidthOverride(16).HeightOverride(16).HAlign(HAlign_Center).VAlign(VAlign_Center)
				[
					LAP::Glyph(LAP::Ico::Send, 11, FLinearColor::White)
				]
			]
		]
		+ SOverlay::Slot()
		[
			SNew(SButton).ButtonStyle(&StopStyle).ToolTipText(LOCTEXT("Stop", "Stop"))
			.Visibility_Lambda([]() { return FPanelState::Get().bBusy ? EVisibility::Visible : EVisibility::Collapsed; })
			.OnClicked(this, &SLocalAgentPanel::OnSendOrStop)
			[
				SNew(SBox).WidthOverride(16).HeightOverride(16).HAlign(HAlign_Center).VAlign(VAlign_Center)
				[
					LAP::Glyph(LAP::Ico::StopCircle, 11, FLinearColor::White)
				]
			]
		]
	];

	ChildSlot
	[
		SNew(SBorder).BorderImage(&BgBrush).Padding(0)
		[
			SNew(SVerticalBox)

			// ---- header: brand + status pill + new chat + settings
			+ SVerticalBox::Slot().AutoHeight()
			[
				SNew(SVerticalBox)
				+ SVerticalBox::Slot().AutoHeight().Padding(12, 8, 8, 6)
				[
					SNew(SHorizontalBox)
					// brand takes the spare width and is clipped when narrow, so the pill and + always fit
					+ SHorizontalBox::Slot().FillWidth(1.f).MinWidth(60.f).VAlign(VAlign_Center).Padding(0, 0, 6, 0)
					[
						SNew(SBox).Clipping(EWidgetClipping::ClipToBounds)
						[
							SNew(SHorizontalBox)
							+ SHorizontalBox::Slot().AutoWidth().VAlign(VAlign_Center)
							[
								SNew(STextBlock).Text(LOCTEXT("Title", "Unreal")).Font(LAP::Font(12, "Bold")).ColorAndOpacity(LAP::Text)
							]
							+ SHorizontalBox::Slot().AutoWidth().VAlign(VAlign_Center).Padding(4, 0, 0, 0)
							[
								SNew(STextBlock).Text(LOCTEXT("Local", "Local")).Font(LAP::Font(12, "Bold")).ColorAndOpacity(LAP::AccentInk)
							]
							+ SHorizontalBox::Slot().AutoWidth().VAlign(VAlign_Center).Padding(4, 0, 0, 0)
							[
								SNew(STextBlock).Text(LOCTEXT("McpPanel", "MCP Panel")).Font(LAP::Font(12, "Bold")).ColorAndOpacity(LAP::Text)
							]
						]
					]
					+ SHorizontalBox::Slot().AutoWidth().VAlign(VAlign_Center).Padding(0, 0, 4, 0)
					[
						SNew(SButton).ButtonStyle(&PillStyle).ToolTipText_Lambda([]() { return FText::FromString(FPanelState::Get().Status + TEXT(" — connection and settings")); })
						.OnClicked_Lambda([]() { LAP::OpenSettings(); return FReply::Handled(); })
						[
							SNew(SHorizontalBox)
							+ SHorizontalBox::Slot().AutoWidth().VAlign(VAlign_Center).Padding(0, 0, 6, 0)
							[
								SNew(SBox).WidthOverride(7).HeightOverride(7)
								[
									SNew(SImage).Image(&DotBrush).ColorAndOpacity_Lambda([]()
									{
										const FString& S = FPanelState::Get().Status;
										return FSlateColor(S == TEXT("connected") ? LAP::Good : (S == TEXT("offline") ? LAP::Bad : LAP::Warn));
									})
								]
							]
							+ SHorizontalBox::Slot().AutoWidth().VAlign(VAlign_Center)
							[
								SNew(STextBlock).Visibility_Lambda([this]() { return PanelWidth() < 330.f ? EVisibility::Collapsed : EVisibility::Visible; }).Font(LAP::Font(9)).ColorAndOpacity(LAP::Muted)
								.Text_Lambda([]()
								{
									const FString& S = FPanelState::Get().Status;
									return FText::FromString(S == TEXT("connected") || S == TEXT("offline") ? S : TEXT("connecting…"));
								})
							]
							+ SHorizontalBox::Slot().AutoWidth().VAlign(VAlign_Center).Padding(6, 0, 0, 0)
							[
								LAP::Glyph(LAP::Ico::Cog, 9, LAP::Muted)
							]
						]
					]
					+ SHorizontalBox::Slot().AutoWidth().VAlign(VAlign_Center)
					[
						MakeIconButton(LAP::Ico::Plus, LOCTEXT("New", "New chat"), []() { FPanelState::Get().Commands.Add(TEXT("new")); return FReply::Handled(); })
					]
				]
				+ SVerticalBox::Slot().AutoHeight()
				[
					SNew(SBox).HeightOverride(1)[SNew(SImage).Image(FCoreStyle::Get().GetBrush("WhiteBrush")).ColorAndOpacity(LAP::Line)]
				]
			]

			// ---- chat
			+ SVerticalBox::Slot().FillHeight(1.f)
			[
				SAssignNew(Chat, SScrollBox)
			]

			// ---- working row
			+ SVerticalBox::Slot().AutoHeight().Padding(14, 2, 0, 0)
			[
				SNew(STextBlock).Text(LOCTEXT("Working", "Working…")).Font(LAP::Font(9)).ColorAndOpacity(LAP::Muted)
				.Visibility_Lambda([]() { return FPanelState::Get().bBusy ? EVisibility::Visible : EVisibility::Collapsed; })
			]

			// ---- composer: one rounded box, input on top, buttons inside the bar
			+ SVerticalBox::Slot().AutoHeight().Padding(12, 6, 12, 12)
			[
				SNew(SBorder).Padding(0)
				.BorderImage_Lambda([this]() -> const FSlateBrush*
				{
					return Input.IsValid() && Input->HasKeyboardFocus() ? &ComposerFocus : &ComposerBrush;
				})
				[
					SNew(SVerticalBox)
					// attached pictures: a chip each (thumbnail, name, remove), then the last note in plain words
					+ SVerticalBox::Slot().AutoHeight().Padding(8, 8, 8, 0)
					[
						SAssignNew(Tray, SWrapBox).UseAllottedSize(true).Visibility(EVisibility::Collapsed)
					]
					+ SVerticalBox::Slot().AutoHeight().Padding(12, 4, 12, 0)
					[
						SAssignNew(TrayNote, STextBlock).AutoWrapText(true).Font(LAP::Font(8)).ColorAndOpacity(LAP::Warn)
						.Visibility(EVisibility::Collapsed)
					]
					+ SVerticalBox::Slot().AutoHeight()
					[
						SNew(SBox).MinDesiredHeight(42).MaxDesiredHeight(140)
						[
							SAssignNew(Input, SMultiLineEditableTextBox)
							.Style(&InputStyle)
							.HintText(LOCTEXT("Hint", "Ask the local model…"))
							.ToolTipText(LOCTEXT("HintTip", "Enter sends, Shift+Enter adds a new line"))
							.AutoWrapText(true)
							.OnKeyDownHandler(this, &SLocalAgentPanel::OnKey)
						]
					]
					+ SVerticalBox::Slot().AutoHeight().Padding(7, 4, 7, 7)
					[
						Bar
					]
				]
			]
		]
	];

	RegisterActiveTimer(0.15f, FWidgetActiveTimerDelegate::CreateSP(this, &SLocalAgentPanel::Poll));
	RebuildNow();
}

FReply SLocalAgentPanel::Send(const FString& Text)
{
	FString T = Text.TrimStartAndEnd();
	if ((T.IsEmpty() && FPanelState::Get().Attachments.Num() == 0) || FPanelState::Get().bBusy)
	{
		return FReply::Handled();
	}
	FPanelState::Get().Commands.Add(TEXT("send:") + T);   // pictures alone may be sent: Python adds the sentence
	return FReply::Handled();
}

FReply SLocalAgentPanel::OnSendOrStop()
{
	if (FPanelState::Get().bBusy)
	{
		FPanelState::Get().Commands.Add(TEXT("stop"));
		return FReply::Handled();
	}
	FString T = Input->GetText().ToString();
	if (!T.TrimStartAndEnd().IsEmpty() || FPanelState::Get().Attachments.Num() > 0)
	{
		Input->SetText(FText::GetEmpty());
		Send(T);
	}
	return FReply::Handled();
}

FReply SLocalAgentPanel::OnKey(const FGeometry&, const FKeyEvent& Key)
{
	if (Key.GetKey() == EKeys::Enter && !Key.IsShiftDown())
	{
		if (!FPanelState::Get().bBusy)
		{
			OnSendOrStop();
		}
		return FReply::Handled();
	}
	// Ctrl+V: a picture on the clipboard, picture files copied in Explorer, or a picture's path is attached;
	// anything else is left to the text box.
	if (Key.GetKey() == EKeys::V && (Key.IsControlDown() || Key.IsCommandDown()))
	{
		if (ClipboardHasPicture())
		{
			FPanelState::Get().Commands.Add(TEXT("attach_paste"));
			return FReply::Handled();
		}
		FString Clip;
		FPlatformApplicationMisc::ClipboardPaste(Clip);
		Clip = Clip.TrimStartAndEnd().TrimQuotes();
		if (Clip.Len() < 600 && !Clip.Contains(TEXT("\n")) && IsPictureFile(Clip) && FPaths::FileExists(Clip))
		{
			FPanelState::Get().Commands.Add(TEXT("attach_file:") + Clip);
			return FReply::Handled();
		}
	}
	return FReply::Unhandled();
}

EActiveTimerReturnType SLocalAgentPanel::Poll(double, float)
{
	if (FPanelState::Get().Revision != SeenRevision)
	{
		RebuildNow();
	}
	return EActiveTimerReturnType::Continue;
}

const FSlateBrush* SLocalAgentPanel::ImageBrush(const FString& Path)
{
	if (TSharedPtr<FSlateBrush>* Found = Brushes.Find(Path))
	{
		return Found->Get();
	}
	UTexture2D* Tex = FPaths::FileExists(Path) ? FImageUtils::ImportFileAsTexture2D(Path) : nullptr;
	if (!Tex)
	{
		return nullptr;
	}
	Textures.Emplace(Tex);
	TSharedPtr<FSlateBrush> B = MakeShared<FSlateBrush>();
	B->SetResourceObject(Tex);
	const float W = 300.f;
	B->ImageSize = FVector2D(W, W * Tex->GetSizeY() / FMath::Max(1, Tex->GetSizeX()));
	Brushes.Add(Path, B);
	return B.Get();
}

static TSharedPtr<FJsonObject> SetupObject()
{
	TSharedPtr<FJsonObject> J;
	const FString& S = FPanelState::Get().SetupJson;
	if (!S.IsEmpty())
	{
		FJsonSerializer::Deserialize(TJsonReaderFactory<>::Create(S), J);
	}
	return J;
}

static TSharedRef<STextBlock> Para(const FString& Text, const FLinearColor& Color, int32 Size = 9, const char* Weight = "Regular")
{
	return SNew(STextBlock).Font(LAP::Font(Size, Weight)).ColorAndOpacity(Color).AutoWrapText(true).Text(FText::FromString(Text));
}

TSharedRef<SWidget> SLocalAgentPanel::MakeSetupState(const TSharedPtr<FJsonObject>& J)
{
	TSharedRef<SVerticalBox> Box = SNew(SVerticalBox)
		+ SVerticalBox::Slot().AutoHeight().HAlign(HAlign_Left)[LAP::Glyph(LAP::Ico::Link, 17, LAP::AccentInk)]
		+ SVerticalBox::Slot().AutoHeight().Padding(0, 8, 0, 6)[Para(J->GetStringField(TEXT("title")), LAP::Text, 14, "Bold")]
		+ SVerticalBox::Slot().AutoHeight().Padding(0, 0, 0, 10)[Para(J->GetStringField(TEXT("intro")), LAP::Muted)];
	FString Wait;
	if (J->TryGetStringField(TEXT("gpu_wait"), Wait) && !Wait.IsEmpty())
	{
		Box->AddSlot().AutoHeight().Padding(0, 0, 0, 10)[Para(Wait, LAP::Warn)];
	}
	auto Step = [&](int32 N, const FString& Text)
	{
		Box->AddSlot().AutoHeight().Padding(0, 0, 0, 6)
		[
			SNew(SHorizontalBox)
			+ SHorizontalBox::Slot().AutoWidth().Padding(0, 0, 6, 0)
			[
				SNew(SBox).WidthOverride(12)[SNew(STextBlock).Font(LAP::Font(9)).ColorAndOpacity(LAP::AccentInk).Text(FText::FromString(FString::Printf(TEXT("%d."), N)))]
			]
			+ SHorizontalBox::Slot().FillWidth(1.f)[Para(Text, LAP::Text2)]
		];
	};
	const TArray<TSharedPtr<FJsonValue>>& Steps = J->GetArrayField(TEXT("steps"));
	if (Steps.Num() > 0) Step(1, Steps[0]->AsString());
	// Get LM Studio / Get Ollama
	TSharedRef<SWrapBox> Links = SNew(SWrapBox).UseAllottedSize(true).InnerSlotPadding(FVector2D(6, 6));
	for (const TSharedPtr<FJsonValue>& V : J->GetArrayField(TEXT("apps")))
	{
		const TSharedPtr<FJsonObject> A = V->AsObject();
		const FString Url = A->GetStringField(TEXT("url"));
		Links->AddSlot()
		[
			SNew(SButton).ButtonStyle(&LinkStyle).ToolTipText(FText::FromString(Url))
			.OnClicked_Lambda([Url]() { FPlatformProcess::LaunchURL(*Url, nullptr, nullptr); return FReply::Handled(); })
			[
				SNew(SHorizontalBox)
				+ SHorizontalBox::Slot().AutoWidth().VAlign(VAlign_Center).Padding(0, 0, 6, 0)[LAP::Glyph(LAP::Ico::ExternalLink, 9, LAP::AccentInk)]
				+ SHorizontalBox::Slot().AutoWidth().VAlign(VAlign_Center)
				[
					SNew(STextBlock).Font(LAP::Font(9)).ColorAndOpacity(LAP::AccentInk).Text(FText::FromString(A->GetStringField(TEXT("label"))))
				]
			]
		];
	}
	Box->AddSlot().AutoHeight().Padding(18, 0, 0, 8)[Links];
	if (Steps.Num() > 1) Step(2, Steps[1]->AsString());
	if (Steps.Num() > 2) Step(3, Steps[2]->AsString());
	Box->AddSlot().AutoHeight().Padding(0, 2, 0, 6)[Para(J->GetStringField(TEXT("gpu")), LAP::Text2)];
	// one card per VRAM size: yours outlined; measured in green, otherwise in the warning colour
	for (const TSharedPtr<FJsonValue>& V : J->GetArrayField(TEXT("tiers")))
	{
		const TSharedPtr<FJsonObject> T = V->AsObject();
		TSharedRef<SVerticalBox> C = SNew(SVerticalBox)
			+ SVerticalBox::Slot().AutoHeight().Padding(0, 0, 0, 3)
			[
				SNew(SHorizontalBox)
				+ SHorizontalBox::Slot().AutoWidth()
				[
					SNew(SBox).WidthOverride(84)[SNew(STextBlock).Font(LAP::Font(9)).ColorAndOpacity(LAP::Muted).Text(FText::FromString(T->GetStringField(TEXT("label"))))]
				]
				+ SHorizontalBox::Slot().FillWidth(1.f)[Para(T->GetStringField(TEXT("model")), LAP::Text, 9, "Bold")]
			]
			+ SVerticalBox::Slot().AutoHeight().Padding(0, 0, 0, 1)[Para(T->GetStringField(TEXT("lmstudio")), LAP::Text2, 8)]
			+ SVerticalBox::Slot().AutoHeight().Padding(0, 0, 0, 3)[Para(T->GetStringField(TEXT("ollama")), LAP::Text2, 8)];
		for (const TCHAR* K : { TEXT("why"), TEXT("also") })
		{
			FString X;
			if (T->TryGetStringField(K, X) && !X.IsEmpty())
			{
				C->AddSlot().AutoHeight().Padding(0, 0, 0, 3)[Para(X, FCString::Strcmp(K, TEXT("why")) == 0 ? LAP::Muted : LAP::Text2, 8)];
			}
		}
		C->AddSlot().AutoHeight()[Para(T->GetStringField(TEXT("tested")), T->GetBoolField(TEXT("good")) ? LAP::Good : LAP::Warn, 8)];
		Box->AddSlot().AutoHeight().Padding(0, 0, 0, 6)
		[
			SNew(SBorder).BorderImage(T->GetBoolField(TEXT("mine")) ? &SetupCardMine : &SetupCard).Padding(FMargin(10, 8))[C]
		];
	}
	// "Settings tips" fold away, as in the other panels
	Box->AddSlot().AutoHeight().Padding(0, 2, 0, 2)
	[
		SNew(SButton).ButtonStyle(&PlainStyle).OnClicked_Lambda([this]() { bTipsOpen = !bTipsOpen; RebuildNow(); return FReply::Handled(); })
		[
			SNew(SHorizontalBox)
			+ SHorizontalBox::Slot().AutoWidth().VAlign(VAlign_Center).Padding(0, 0, 6, 0)[LAP::Glyph(bTipsOpen ? LAP::Ico::AngleDown : LAP::Ico::AngleRight, 9, LAP::AccentInk)]
			+ SHorizontalBox::Slot().AutoWidth().VAlign(VAlign_Center)
			[
				SNew(STextBlock).Font(LAP::Font(9)).ColorAndOpacity(LAP::AccentInk).Text(FText::FromString(J->GetStringField(TEXT("tips_title"))))
			]
		]
	];
	if (bTipsOpen)
	{
		for (const TSharedPtr<FJsonValue>& V : J->GetArrayField(TEXT("tips")))
		{
			Box->AddSlot().AutoHeight().Padding(15, 0, 0, 4)[Para(V->AsString(), LAP::Muted, 8)];
		}
	}
	// Check again + Try it without a model
	Box->AddSlot().AutoHeight().Padding(0, 8, 0, 6)
	[
		SNew(SWrapBox).UseAllottedSize(true).InnerSlotPadding(FVector2D(8, 6))
		+ SWrapBox::Slot()
		[
			SNew(SButton).ButtonStyle(&CheckStyle).ToolTipText(LOCTEXT("CheckTip", "Look for LM Studio, Ollama and llama.cpp again"))
			.OnClicked_Lambda([]() { FPanelState::Get().Commands.Add(TEXT("firstrun:check")); return FReply::Handled(); })
			[
				SNew(SHorizontalBox)
				+ SHorizontalBox::Slot().AutoWidth().VAlign(VAlign_Center).Padding(0, 0, 6, 0)[LAP::Glyph(LAP::Ico::Refresh, 9, FLinearColor::White)]
				+ SHorizontalBox::Slot().AutoWidth().VAlign(VAlign_Center)
				[
					SNew(STextBlock).Font(LAP::Font(9, "Bold")).ColorAndOpacity(FLinearColor::White).Text(FText::FromString(J->GetStringField(TEXT("check"))))
				]
			]
		]
		+ SWrapBox::Slot()
		[
			SNew(SButton).ButtonStyle(&LinkStyle).ToolTipText(FText::FromString(J->GetStringField(TEXT("demo_note"))))
			.OnClicked_Lambda([]() { FPanelState::Get().Commands.Add(TEXT("firstrun:demo")); return FReply::Handled(); })
			[
				SNew(SHorizontalBox)
				+ SHorizontalBox::Slot().AutoWidth().VAlign(VAlign_Center).Padding(0, 0, 6, 0)[LAP::Glyph(LAP::Ico::Play, 9, LAP::Text)]
				+ SHorizontalBox::Slot().AutoWidth().VAlign(VAlign_Center)
				[
					SNew(STextBlock).Font(LAP::Font(9)).ColorAndOpacity(LAP::Text).Text(FText::FromString(J->GetStringField(TEXT("demo"))))
				]
			]
		]
	];
	FString Still;
	if (J->TryGetStringField(TEXT("still_none"), Still) && !Still.IsEmpty())
	{
		Box->AddSlot().AutoHeight().Padding(0, 0, 0, 4)[Para(Still, LAP::Warn)];
	}
	Box->AddSlot().AutoHeight().Padding(0, 0, 0, 4)[Para(J->GetStringField(TEXT("demo_note")), LAP::Muted, 8)];
	Box->AddSlot().AutoHeight().Padding(0, 0, 0, 4)[Para(J->GetStringField(TEXT("other")), LAP::Muted, 8)];
	return Box;
}

TSharedRef<SWidget> SLocalAgentPanel::MakeEmptyState()
{
	const TSharedPtr<FJsonObject> J = SetupObject();
	if (J.IsValid() && J->HasField(TEXT("title")))
	{
		return MakeSetupState(J);
	}
	FString Looking;
	if (J.IsValid() && J->TryGetStringField(TEXT("looking"), Looking))
	{
		return SNew(SVerticalBox)
			+ SVerticalBox::Slot().AutoHeight().HAlign(HAlign_Left).Padding(0, 0, 0, 8)[LAP::Glyph(LAP::Ico::Search, 15, LAP::AccentInk)]
			+ SVerticalBox::Slot().AutoHeight()[Para(Looking, LAP::Muted)];
	}
	FString Found;
	const bool bFound = J.IsValid() && J->TryGetStringField(TEXT("found"), Found) && !Found.IsEmpty();
	// As .cmcp-empty: sparkles icon, title, body, then example cards (icon + text + arrow-up-right).
	TSharedRef<SVerticalBox> Box = SNew(SVerticalBox)
		+ SVerticalBox::Slot().AutoHeight().HAlign(HAlign_Left)
		[
			LAP::Glyph(LAP::Ico::Sparkles, 17, LAP::AccentInk)
		]
		+ SVerticalBox::Slot().AutoHeight().Padding(0, 8, 0, 5)
		[
			SNew(STextBlock).Font(LAP::Font(14, "Bold")).ColorAndOpacity(LAP::Text).AutoWrapText(true)
			.Text_Lambda([]()
			{
				const FString& M = FPanelState::Get().Model;
				return FText::FromString((M.IsEmpty() ? FString(TEXT("Your local model")) : LAP::ShortModel(M)) + TEXT(" is at your level"));
			})
		]
		+ SVerticalBox::Slot().AutoHeight().Padding(0, 0, 0, 14)
		[
			SNew(STextBlock).Font(LAP::Font(9)).ColorAndOpacity(LAP::Muted).AutoWrapText(true)
			.Text(LOCTEXT("Empty2", "Build, edit and check the open level in chat: spawn and move actors, colour them, light the level and look at it. Everything runs on this PC."))
		];
	if (bFound)   // "Connected to LM Studio (model)." after the first-run search switched servers
	{
		Box->AddSlot().AutoHeight().Padding(0, 0, 0, 12)[Para(Found, LAP::Good)];
	}
	for (const LAP::FExample& Ex : LAP::Examples)
	{
		const FString Prompt = Ex.Text;
		Box->AddSlot().AutoHeight().Padding(0, 0, 0, 6)
		[
			SNew(SButton).ButtonStyle(&CardStyle).ToolTipText(FText::FromString(Prompt))
			.OnClicked_Lambda([this, Prompt]()
			{
				// Like the ComfyUI panel: a click fills the composer, so the prompt can be edited before sending.
				if (Input.IsValid())
				{
					Input->SetText(FText::FromString(Prompt));
					FSlateApplication::Get().SetKeyboardFocus(Input, EFocusCause::SetDirectly);
				}
				return FReply::Handled();
			})
			[
				SNew(SHorizontalBox)
				+ SHorizontalBox::Slot().AutoWidth().VAlign(VAlign_Center).Padding(0, 0, 10, 0)
				[
					LAP::Glyph(Ex.Icon, 10, LAP::AccentInk)
				]
				+ SHorizontalBox::Slot().FillWidth(1.f).VAlign(VAlign_Center)
				[
					SNew(STextBlock).Font(LAP::Font(9)).ColorAndOpacity(LAP::Text).AutoWrapText(true).Text(FText::FromString(Prompt))
				]
				+ SHorizontalBox::Slot().AutoWidth().VAlign(VAlign_Center).Padding(8, 0, 0, 0)
				[
					LAP::Glyph(LAP::Ico::ArrowUpRight, 10, LAP::Muted)
				]
			]
		];
	}
	return Box;
}

static bool IsActivity(const FString& Kind)
{
	return Kind.StartsWith(TEXT("tool")) || Kind == TEXT("error") || Kind == TEXT("info") || Kind == TEXT("image");
}

TSharedRef<SWidget> SLocalAgentPanel::MakeRow(int32 Index)
{
	const FPanelMessage& M = FPanelState::Get().Messages[Index];
	const FText Txt = FText::FromString(M.Text);

	if (M.Kind == TEXT("you"))
	{
		return SNew(SHorizontalBox)
			+ SHorizontalBox::Slot().FillWidth(0.1f)[SNew(SSpacer)]
			+ SHorizontalBox::Slot().AutoWidth().MaxWidth(360.f).HAlign(HAlign_Right)
			[
				SNew(SBorder).BorderImage(&TintBrush).Padding(FMargin(12, 9))
				[
					SNew(STextBlock).Text(Txt).AutoWrapText(true).Font(LAP::Font(10)).ColorAndOpacity(LAP::Text)
				]
			];
	}
	if (IsActivity(M.Kind))
	{
		// As .cmcp-activity: a card row with the tool's icon (accent), the text, and a green check when done.
		const bool bErr = M.Kind == TEXT("error");
		const bool bInfo = M.Kind == TEXT("info");
		FString Tool;
		M.Kind.Split(TEXT(":"), nullptr, &Tool);
		const TCHAR Icon = bErr ? LAP::Ico::Warn : bInfo ? LAP::Ico::InfoCircle : M.Kind == TEXT("image") ? LAP::Ico::Eye : LAP::ToolIcon(Tool);

		TSharedRef<SHorizontalBox> Head = SNew(SHorizontalBox)
			+ SHorizontalBox::Slot().AutoWidth().VAlign(VAlign_Center).Padding(0, 0, 8, 0)
			[
				LAP::Glyph(Icon, 9, bErr ? LAP::Bad : LAP::AccentInk)
			]
			+ SHorizontalBox::Slot().FillWidth(1.f).VAlign(VAlign_Center)
			[
				SNew(STextBlock).Text(Txt).AutoWrapText(true).Font(LAP::Font(9)).ColorAndOpacity(bErr ? LAP::Bad : LAP::Text2)
			];
		if (!bErr && !bInfo)
		{
			Head->AddSlot().AutoWidth().VAlign(VAlign_Center).Padding(8, 0, 0, 0)
			[
				LAP::Glyph(LAP::Ico::Check, 9, LAP::Good)
			];
		}
		TSharedRef<SVerticalBox> Box = SNew(SVerticalBox) + SVerticalBox::Slot().AutoHeight()[Head];
		if (M.Kind == TEXT("image"))
		{
			if (const FSlateBrush* B = ImageBrush(M.ImagePath))
			{
				Box->AddSlot().AutoHeight().Padding(17, 8, 0, 2).HAlign(HAlign_Left)[SNew(SImage).Image(B)];
				// copy the picture shown here (a viewport look, or a picture that was attached) to the clipboard
				const FString Path = M.ImagePath;
				Box->AddSlot().AutoHeight().Padding(13, 2, 0, 0).HAlign(HAlign_Left)
				[
					SNew(SButton).ButtonStyle(&IconStyle).ContentPadding(FMargin(4, 2))
					.ToolTipText(LOCTEXT("CopyPicTip", "Copy this picture to the clipboard"))
					.OnClicked_Lambda([Path]() { FPanelState::Get().Commands.Add(TEXT("copy_picture:") + Path); return FReply::Handled(); })
					[
						SNew(STextBlock).Text(LOCTEXT("CopyPic", "Copy picture")).Font(LAP::Font(8)).ColorAndOpacity(LAP::AccentInk)
					]
				];
			}
		}
		return SNew(SBorder).BorderImage(bErr ? &ActErrBrush : &ActBrush).Padding(FMargin(10, 7))[Box];
	}
	// agent: plain, unboxed text
	return SNew(STextBlock).Text(Txt).AutoWrapText(true).Font(LAP::Font(10)).ColorAndOpacity(LAP::Text);
}

void SLocalAgentPanel::RebuildNow()
{
	SeenRevision = FPanelState::Get().Revision;
	if (!Chat.IsValid())
	{
		return;
	}
	RebuildTray();
	Chat->ClearChildren();
	const int32 N = FPanelState::Get().Messages.Num();
	if (N == 0)
	{
		Chat->AddSlot().Padding(12, 18, 12, 0)[MakeEmptyState()];
	}
	for (int32 i = FMath::Max(0, N - 80); i < N; ++i)
	{
		const bool bTight = IsActivity(FPanelState::Get().Messages[i].Kind);
		Chat->AddSlot().Padding(12, bTight ? 2 : 6, 12, bTight ? 2 : 6)[MakeRow(i)];
	}
	if (N == 0)
	{
		Chat->ScrollToStart();   // the setup screen and the empty chat read from the top
	}
	else
	{
		Chat->ScrollToEnd();
	}
}

#undef LOCTEXT_NAMESPACE
