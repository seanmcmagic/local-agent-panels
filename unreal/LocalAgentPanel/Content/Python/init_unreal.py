# Runs at editor start-up for every plugin with Content/Python. Hooks the agent into the editor tick.
import unreal

try:
    import local_agent_panel
    local_agent_panel.startup()
except Exception as e:  # never break editor start-up
    unreal.log_error(f"LocalAgentPanel: Python start-up failed: {e}")
