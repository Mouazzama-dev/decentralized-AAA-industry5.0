import {
    registerIdentity,
    getAllIdentities,
    approveIdentity,
    getIdentityByName,
    getIdentityByMarker
} from "../services/identity.service.js";
import { agent } from "../agent.js";
import {
    addTrustedIssuer,
    getTrustedIssuersDetail,
    cacheDidDocument,
    listCachedDIDDocuments
} from "../services/trust.service.js";



const register = async (req,res)=>{

    try{

        const {
            alias,
            type,
            allowedActions=[],
            siteId,
            family
        } = req.body;


        if(!alias || !type){
            return res.status(400).json({
                error:"alias + type required"
            });
        }


        if(
            !["operator","machine"]
            .includes(type)
        ){
            return res.status(400).json({
                error:"invalid type"
            });
        }


        const result =
            await registerIdentity({
                alias,
                type,
                allowedActions,
                siteId,
                family
            });


        res.json({
            success:true,
            ...result
        });


    }catch(error){

        res.status(500).json({
            error:error.message
        });

    }
};



const getAll = async(req,res)=>{

    try{

        const data =
            await getAllIdentities();

        res.json(data);

    }catch(error){

        res.status(500).json({
            error:error.message
        });

    }

};

const approve = async(req,res)=>{

    try {

        const { did } = req.body;


        if(!did){
            return res.status(400).json({
                error:"DID required"
            });
        }


        const result =
            await approveIdentity(did);


        res.json({
            success:true,
            identity:result
        });


    } catch(error){

        res.status(500).json({
            error:error.message
        });

    }

};


const addTrust = async (req, res) => {
    try {
        const { did, role } = req.body;
        if (!did) return res.status(400).json({ error: "did required" });
        const validRoles = ["localAdmin", "platformRoot", "factoryDid"];
        const resolvedRole = validRoles.includes(role) ? role : "localAdmin";
        const issuers = await addTrustedIssuer({ did, role: resolvedRole });
        res.json({ success: true, trustedIssuers: issuers });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

const getTrust = async (req, res) => {
    try {
        const issuers = await getTrustedIssuersDetail();
        res.json({ trustedIssuers: issuers });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

// C4: manually (re-)cache a DID document for offline VC verification.
// Useful when a Platform Root DID is rotated or when cache needs refreshing.
const cacheRootKey = async (req, res) => {
    try {
        const { did } = req.body;
        if (!did) return res.status(400).json({ error: "did required" });
        const document = await cacheDidDocument(did);
        const cached = await listCachedDIDDocuments();
        res.json({ success: true, did, cachedAt: new Date(), totalCached: cached.length });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

const getCachedKeys = async (req, res) => {
    try {
        const cached = await listCachedDIDDocuments();
        res.json({ count: cached.length, cachedDIDs: cached });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

const getByName = async (req, res) => {
    try {
        const { alias } = req.query;
        if (!alias) return res.status(400).json({ error: "alias query param required" });
        const identity = await getIdentityByName(alias);
        if (!identity) return res.status(404).json({ error: "Identity not found" });
        res.json(identity);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

// Returns the first DID this agent actually manages — used by the dashboard
// to set adminDid to a DID whose private key exists in the local JSON store.
const getAgentDid = async (req, res) => {
    try {
        const dids = await agent.didManagerFind();
        if (dids.length === 0) return res.status(404).json({ error: "No agent DIDs found" });
        res.json({ did: dids[0].did });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

const getByMarker = async (req, res) => {
    try {
        const { marker, site, family } = req.query;
        if (!marker) return res.status(400).json({ error: "marker query param required" });
        const identity = await getIdentityByMarker(marker, site, family);
        if (!identity) return res.status(404).json({ error: "Device not found for marker " + marker });
        res.json(identity);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

export {
    register,
    getAll,
    approve,
    addTrust,
    getTrust,
    cacheRootKey,
    getCachedKeys,
    getAgentDid,
    getByName,
    getByMarker
};