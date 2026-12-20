@echo off
rem Copies the local-model MCP panel add-on into Blender 5.3.x's user add-ons folder (5.3.0 and 5.3.1 share it).
rem Double-click it (or run it from your own terminal), then restart Blender. The add-on stays enabled:
rem the module name, mcp_panel_local, is the same as before.
set ADDONS=%APPDATA%\Blender Foundation\Blender\5.3\scripts\addons
robocopy "%~dp0mcp_panel_local" "%ADDONS%\mcp_panel_local" /E /XD __pycache__ /NFL /NDL /NJH /NJS
rem the loop's context logic and sentences are shared with the other panels (shared\agent-core)
copy /Y "%~dp0..\..\shared\agent-core\prompts.json" "%ADDONS%\mcp_panel_local\prompts.json" >nul
copy /Y "%~dp0..\..\shared\agent-core\compact.py" "%ADDONS%\mcp_panel_local\compact.py" >nul
copy /Y "%~dp0..\..\shared\agent-core\model-profiles.json" "%ADDONS%\mcp_panel_local\model-profiles.json" >nul
if exist "%ADDONS%\mcp_panel_local.py" del "%ADDONS%\mcp_panel_local.py"
echo Installed to %ADDONS%\mcp_panel_local
pause
