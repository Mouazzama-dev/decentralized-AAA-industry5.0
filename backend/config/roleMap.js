/*
 * Keystone role  →  IoTronic action mapping   (spec item 7)
 * ----------------------------------------------------------
 * Real IoTronic action names, confirmed by Mohsen (Stack4Things side):
 *   Plugin : PluginInject, PluginStart, PluginStop, PluginCall, PluginRemove,
 *            PluginReboot, PluginStatus
 *   Service: ServiceEnable, ServiceDisable, ServiceRestore
 *   Device : DeviceReboot, DeviceRestartLR, DevicePing
 *   Board  : BoardUpdate, BoardDelete
 *
 * IoTronic never sends start/stop/call/status — it sends PluginStart/Stop/Call/Status.
 *
 * Roles:
 *   admin_iot_project    = all actions
 *   manager_iot_project  = all plugin + all service actions + DeviceReboot
 *   user_iot             = PluginStart, PluginStop, PluginCall, PluginStatus
 *   (per Mohsen: manager_iot_project also gets the four user-level plugin verbs,
 *    which it already does as a plugin-actions superset.)
 */

export const IOT_ACTION_GROUPS = {
    plugin:  ["PluginInject", "PluginStart", "PluginStop", "PluginCall", "PluginRemove", "PluginReboot", "PluginStatus"],
    service: ["ServiceEnable", "ServiceDisable", "ServiceRestore"],
    device:  ["DeviceReboot", "DeviceRestartLR", "DevicePing"],
    board:   ["BoardUpdate", "BoardDelete"]
};

const dedupe = (arr) => [...new Set(arr)];

// Explicit action set per role (clearer than group math for the mixed cases).
const ROLE_ACTIONS = {
    admin_iot_project: dedupe([
        ...IOT_ACTION_GROUPS.plugin,
        ...IOT_ACTION_GROUPS.service,
        ...IOT_ACTION_GROUPS.device,
        ...IOT_ACTION_GROUPS.board
    ]),
    manager_iot_project: dedupe([
        ...IOT_ACTION_GROUPS.plugin,
        ...IOT_ACTION_GROUPS.service,
        "DeviceReboot"
    ]),
    user_iot: ["PluginStart", "PluginStop", "PluginCall", "PluginStatus"]
};

// Every action name the gateway knows about.
export const allActions = () =>
    dedupe(Object.values(IOT_ACTION_GROUPS).flat());

// The action names granted by a role, or [] for an unknown role.
export const actionsForRole = (role) => {
    const actions = ROLE_ACTIONS[role];
    return actions ? [...actions] : [];
};

// Union of actions granted by a set of roles (a user may hold several).
export const actionsForRoles = (roles = []) =>
    dedupe((roles || []).flatMap((r) => actionsForRole(r)));

export const knownRoles = () => Object.keys(ROLE_ACTIONS);

export const isKnownRole = (role) => Object.prototype.hasOwnProperty.call(ROLE_ACTIONS, role);
