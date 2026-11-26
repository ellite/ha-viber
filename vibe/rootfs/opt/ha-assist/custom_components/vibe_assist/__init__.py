"""Home Assistant-owned conversations using the scoped HA Viber adapter."""

from dataclasses import dataclass
import logging

from homeassistant.config_entries import ConfigEntry
from homeassistant.const import CONF_API_KEY, CONF_URL
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import ConfigEntryAuthFailed, ConfigEntryError, ConfigEntryNotReady, HomeAssistantError
from homeassistant.helpers.aiohttp_client import async_get_clientsession

from .client import AssistAuthError, AssistClient
from .const import PLATFORMS


@dataclass
class RuntimeData:
    client: AssistClient
    info: dict


type VibeConfigEntry = ConfigEntry[RuntimeData]


async def async_setup_entry(hass: HomeAssistant, entry: VibeConfigEntry) -> bool:
    if not entry.data.get("addon_slug"):
        raise ConfigEntryError("Remove the old manually paired HA Viber Assist entry and configure the discovered app through Supervisor")
    client = AssistClient(async_get_clientsession(hass), entry.data[CONF_URL], entry.data[CONF_API_KEY])
    try:
        info = await client.info()
    except AssistAuthError as err:
        raise ConfigEntryAuthFailed("Renew the HA Viber pairing credential") from err
    except HomeAssistantError as err:
        raise ConfigEntryNotReady("HA Viber Assist is unavailable") from err
    entry.runtime_data = RuntimeData(client, info)
    entry.async_on_unload(entry.add_update_listener(_async_reload))
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    return True


async def _async_reload(hass: HomeAssistant, entry: VibeConfigEntry) -> None:
    await hass.config_entries.async_reload(entry.entry_id)


async def async_unload_entry(hass: HomeAssistant, entry: VibeConfigEntry) -> bool:
    await entry.runtime_data.client.close()
    return await hass.config_entries.async_unload_platforms(entry, PLATFORMS)


async def async_remove_entry(hass: HomeAssistant, entry: VibeConfigEntry) -> None:
    client = AssistClient(async_get_clientsession(hass), entry.data[CONF_URL], entry.data[CONF_API_KEY])
    try:
        await client.revoke()
    except HomeAssistantError:
        logging.getLogger(__name__).warning("Could not revoke pairing while the app is unavailable; configuring it again through Supervisor replaces the old key")
