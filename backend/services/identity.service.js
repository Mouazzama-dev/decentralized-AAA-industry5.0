import { agent } from "../agent.js";
import IdentityModel from "../models/Identity.js";


const registerIdentity = async ({
    alias,
    type,
    allowedActions = [],
    siteId,
    family
}) => {

    const identity = await agent.didManagerCreate({
        alias,
        provider: "did:ethr:sepolia"
    });


    let store = await IdentityModel.findOne({
        key: "main_store"
    });


    if (!store) {
        store = await IdentityModel.create({
            key: "main_store"
        });
    }

    const entry = {
        alias,
        did: identity.did,
        type,
        status: "PENDING",
        allowedActions: type === "machine" ? allowedActions : []
    };
    if (type === "machine" && siteId) entry.siteId = siteId;
    if (type === "machine" && family)  entry.family  = family;

    store.pending.push(entry);


    await store.save();


    return {
        did: identity.did,
        status: "PENDING"
    };
};



const getAllIdentities = async () => {

    let store = await IdentityModel.findOne({
        key: "main_store"
    });


    if (!store) {

        store = await IdentityModel.create({
            key:"main_store",
            operators:[],
            machines:[],
            pending:[]
        });

    }


    return {
        operators: store.operators,
        machines: store.machines,
        pending: store.pending
    };
};

const approveIdentity = async (did) => {

    const store = await IdentityModel.findOne({
        key: "main_store"
    });


    if (!store) {
        throw new Error("Identity store not found");
    }


    const index = store.pending.findIndex(
        item => item.did === did
    );


    if (index === -1) {
        throw new Error("DID not found in pending list");
    }


    const identity = store.pending[index];


    identity.status = "ACTIVE";


    if (identity.type === "operator") {

        store.operators.push(identity);

    } else if (identity.type === "machine") {

        identity.markerId = store.machines.length + 1;
        store.machines.push(identity);

    }


    store.pending.splice(index,1);


    await store.save();


    return identity;
};


const getIdentityByName = async (alias) => {
    const store = await IdentityModel.findOne({ key: "main_store" });
    if (!store) return null;
    const needle = alias.toLowerCase();
    const inOperators = store.operators.find(o => o.alias?.toLowerCase() === needle);
    if (inOperators) return { ...inOperators, listType: "operators" };
    const inMachines = store.machines.find(m => m.alias?.toLowerCase() === needle);
    if (inMachines) return { ...inMachines, listType: "machines" };
    const inPending = store.pending.find(p => p.alias?.toLowerCase() === needle);
    if (inPending) return { ...inPending, listType: "pending" };
    return null;
};

const getIdentityByMarker = async (markerId, siteId, family) => {
    const store = await IdentityModel.findOne({ key: "main_store" });
    if (!store) return null;
    const id = parseInt(markerId, 10);
    return store.machines.find(m => {
        if (m.markerId !== id) return false;
        if (siteId && m.siteId && m.siteId !== siteId) return false;
        if (family && m.family && m.family !== family) return false;
        return true;
    }) ?? null;
};

export {
    registerIdentity,
    getAllIdentities,
    approveIdentity,
    getIdentityByName,
    getIdentityByMarker
};