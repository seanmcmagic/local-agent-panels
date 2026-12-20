#pragma once

/** Read-only viewport frame server for the ComfyUI panel's watch-only Unreal window. See FrameServer.cpp. */
struct FLapFrameServer
{
	static void Start();
	static void Stop();
};
