import crypto from "crypto";


const hashData = (data)=>{

    return crypto
        .createHash("sha256")
        .update(JSON.stringify(data))
        .digest("hex");

};


// item 5 fix (Mohsen): a Merkle internal node is plain sha256(left || right),
// NOT sha256(JSON.stringify(...)). left/right are the child hex-string hashes and
// are concatenated as hex strings.
// NOTE: confirm hex-string vs raw-byte concatenation with Stack4Things before any
// real record is anchored — the convention is irreversible once anchored.
const hashPair = (left, right) =>
    crypto.createHash("sha256").update(left + right).digest("hex");



// The Merkle leaf for an event.
// item 2: a raw s4t.audit event already carries leafHash = sha256(raw bytes) —
// use it as-is and never rebuild the JSON. Structured events (no leafHash) fall
// back to hashing the event object.
const leafOf = (event) =>
    event && event.leafHash ? event.leafHash : hashData(event);


const generateMerkleRoot = (events)=>{


    let hashes =
        events.map(leafOf);



    while(hashes.length > 1){


        const nextLevel = [];



        for(
            let i=0;
            i<hashes.length;
            i += 2
        ){


            const left =
                hashes[i];


            const right =
                hashes[i+1]
                || left;



            nextLevel.push(
                hashPair(left, right)
            );

        }


        hashes = nextLevel;

    }


    return hashes[0];

};



// item 8: inclusion proof for a leaf, mirroring generateMerkleRoot's construction
// exactly (parent = hashData(left+right); an odd node is duplicated as its own
// sibling). `leaves` are the ordered leaf hashes; `index` is the leaf's position.
// Returns [{ position: "left"|"right", hash }] from leaf level up to the root.
const generateMerkleProof = (leaves, index) => {
    const proof = [];
    let idx = index;
    let level = [...leaves];

    while (level.length > 1) {
        const isRight = idx % 2 === 1;
        const siblingIdx = isRight ? idx - 1 : idx + 1;
        // Odd node with no right neighbour is hashed against itself.
        const sibling = siblingIdx < level.length ? level[siblingIdx] : level[idx];
        proof.push({ position: isRight ? "left" : "right", hash: sibling });

        const next = [];
        for (let i = 0; i < level.length; i += 2) {
            const left = level[i];
            const right = level[i + 1] || left;
            next.push(hashPair(left, right));
        }
        idx = Math.floor(idx / 2);
        level = next;
    }

    return proof;
};

// Recompute the root from a leaf + its proof (same hashing as above).
const verifyProof = (leaf, proof, root) => {
    let h = leaf;
    for (const p of proof) {
        h = p.position === "left" ? hashPair(p.hash, h) : hashPair(h, p.hash);
    }
    return h === root;
};


export {
    generateMerkleRoot,
    leafOf,
    generateMerkleProof,
    verifyProof
};