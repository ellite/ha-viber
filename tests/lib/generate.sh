# Runs the real startup script from the image, up to the point where it would start the terminal.
source /repo/tests/lib/bashio.sh
# with-contenv gives the real startup script the Supervisor token.
export SUPERVISOR_TOKEN=test-supervisor-token
mkdir -p /data /run/s6/container_environment
printf %s "$PATH" > /run/s6/container_environment/PATH
printf test-supervisor-token > /run/s6/container_environment/SUPERVISOR_TOKEN
sed -n '/^export HOME/,/^# --- terminal/p' /etc/s6-overlay/s6-rc.d/vibe-terminal/run | sed '$d' > /tmp/startup.sh
source /tmp/startup.sh
