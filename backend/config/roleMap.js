/*
 * Keystone role  →  IoTronic action mapping   (spec item 7)
 * ----------------------------------------------------------
 * A permit holds the PROJECT, the ROLE and IoTronic ACTION names
 * (PluginInject, ServiceDisable, DeviceReboot, ...) — never WELD/CUT.
 *
 * Spec-defined roles:
 *   admin_iot_project    = all actions
 *   manager_iot_project  = plugin and service actions + reboot
 *   user_iot             = start, stop, call, status  (only)
 *
 * ⚠️ TWO THINGS TO CONFIRM WITH THE STACK4THINGS TEAM:
 *   1. The exact IoTronic action vocabulary. The spec names a few by example
 *      (PluginInject, ServiceDisable, DeviceReboot) and the four user_iot verbs
 *      (start/stop/call/status). The remaining plugin/service names below are a
 *      reasonable grouping — adjust the arrays if the real names differ.
 *   2. Whether manager_iot_project should ALSO include the basic user_iot verbs.
 *      Taken literally, the spec lists start/stop/call/status only under user_iot,
 *      so manager does NOT get them here. A natural role hierarchy would include
 *      them — flip `manager` to add 'basic' below if the team confirms.
 *
 * Everything here is plain data + pure functions so it is trivial to change and
 * trivial to unit-test without a database.
 */

// IoTronic actions grouped by category.
export const IOT_ACTION_GROUPS = {
    // Basic board/plugin lifecycle — the only actions a plain user_iot gets.
    basic:   ["start", "stop", "call", "status"],

    // Plugin management (spec example: PluginInject).
    plugin:  ["PluginInject", "PluginStart", "PluginStop", "PluginCall", "PluginRemove"],

    // Service management (spec example: ServiceDisable).
    service: ["ServiceEnable", "ServiceDisable", "ServiceRestore"],

    // Device-level operations (spec example: DeviceReboot).
    device:  ["DeviceReboot"]
};

// Which action groups each Keystone role grants.
const ROLE_GROUPS = {
    admin_iot_project:   ["basic", "plugin", "service", "device"], // all
    manager_iot_project: ["plugin", "service", "device"],          // plugin + service + reboot
    user_iot:            ["basic"]                                 // start/stop/call/status
};

const dedupe = (arr) => [...new Set(arr)];

// Every action name the gateway knows about (across all groups).
export const allActions = () =>
    dedupe(Object.values(IOT_ACTION_GROUPS).flat());

// The action names granted by a role, or [] for an unknown role.
export const actionsForRole = (role) => {
    const groups = ROLE_GROUPS[role];
    if (!groups) return [];
    return dedupe(groups.flatMap((g) => IOT_ACTION_GROUPS[g] || []));
};

// Union of actions granted by a set of roles (a user may hold several).
export const actionsForRoles = (roles = []) =>
    dedupe((roles || []).flatMap((r) => actionsForRole(r)));

export const knownRoles = () => Object.keys(ROLE_GROUPS);

export const isKnownRole = (role) => Object.prototype.hasOwnProperty.call(ROLE_GROUPS, role);
