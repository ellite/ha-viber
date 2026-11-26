# Stand-in for bashio: option values come from OPT_<name>; unset options read as "null", like real bashio.
bashio::config() { local v="OPT_$1"; printf '%s' "${!v-null}"; }
bashio::var.has_value() { [ -n "$1" ] && [ "$1" != null ]; }
bashio::log.info() { :; }
bashio::log.warning() { echo "WARN $*"; }
