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
rem first-run "Connect a model" setup: server list, wording is in prompts.json, the scripted demo model
copy /Y "%~dp0..\..\shared\agent-core\first_run.py" "%ADDONS%\mcp_panel_local\first_run.py" >nul
copy /Y "%~dp0..\..\shared\agent-core\share_card.py" "%ADDONS%\mcp_panel_local\share_card.py" >nul
rem Critique by a reviewer model and the shipped seed lessons
copy /Y "%~dp0..\..\shared\agent-core\critique.py" "%ADDONS%\mcp_panel_local\critique.py" >nul
copy /Y "%~dp0..\..\shared\agent-core\lessons-seed.json" "%ADDONS%\mcp_panel_local\lessons-seed.json" >nul
copy /Y "%~dp0..\..\shared\agent-core\providers.json" "%ADDONS%\mcp_panel_local\providers.json" >nul
copy /Y "%~dp0..\..\shared\agent-core\demo-scripts.json" "%ADDONS%\mcp_panel_local\demo-scripts.json" >nul
rem pictures attached to a prompt: the shared rules and the Windows clipboard helper
copy /Y "%~dp0..\..\shared\agent-core\attachments.py" "%ADDONS%\mcp_panel_local\attachments.py" >nul
copy /Y "%~dp0..\..\shared\agent-core\clipboard-image.ps1" "%ADDONS%\mcp_panel_local\clipboard-image.ps1" >nul
rem your own servers, if you keep a providers.local.json (never committed or shipped)
if exist "%~dp0..\..\shared\agent-core\providers.local.json" copy /Y "%~dp0..\..\shared\agent-core\providers.local.json" "%ADDONS%\mcp_panel_local\providers.local.json" >nul
if exist "%ADDONS%\mcp_panel_local.py" del "%ADDONS%\mcp_panel_local.py"
echo Installed to %ADDONS%\mcp_panel_local
pause
