import { verifyCredential, verifyCredentialOffline } from "./vc.service.js";
import { isIssuerTrusted, getCachedDIDDocument } from "./trust.service.js";


const checkAuthorization = async ({
    credential,
    operatorDid,
    machineDid,
    action
}) => {
    let verification;

    // Check ③a: Verify VC signature.
    // Veramo's verifyCredential never throws — it catches RPC failures internally
    // and returns { verified: false }. So: if live verification fails for any reason,
    // attempt offline verification using the MongoDB-cached DID document (C4).
    // If the credential signature is genuinely invalid, verifyCredentialOffline also
    // throws (did-jwt's verifyJWT fails cryptographically), and we deny normally.
    verification = await verifyCredential(credential);

    if (!verification.verified) {
        try {
            verification = await verifyCredentialOffline(credential, getCachedDIDDocument);
            console.log("[C4] Offline VC verification succeeded (live path returned verified:false)");
        } catch (offlineErr) {
            return { authorized: false, reason: "Invalid credential", failedGate: 'g3b' };
        }
    }

    const issuerDid = verification.verifiableCredential?.issuer?.id
        ?? verification.verifiableCredential?.issuer;

    const trusted = await isIssuerTrusted(issuerDid);
    if (!trusted) {
        return { authorized: false, reason: `VC issuer not trusted: ${issuerDid}`, failedGate: 'g3b' };
    }

    const subject = verification.verifiableCredential?.credentialSubject;

    if (subject.id !== operatorDid) {
        return { authorized: false, reason: "Operator mismatch", failedGate: 'g3a' };
    }

    if (subject.machine !== machineDid) {
        return { authorized: false, reason: "Machine mismatch", failedGate: 'g3a' };
    }

    if (!subject.allowedActions.includes(action)) {
        return { authorized: false, reason: "Action not permitted", failedGate: 'g3c' };
    }



    return {
        authorized: true,
        reason: "Access granted",
        ...(verification.offlineMode ? { offlineMode: true } : {})
    };

};


export {
    checkAuthorization
};