import crypto from "crypto";


const hashData = (data)=>{

    return crypto
        .createHash("sha256")
        .update(JSON.stringify(data))
        .digest("hex");

};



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
                hashData(
                    left + right
                )
            );

        }


        hashes = nextLevel;

    }


    return hashes[0];

};



export {
    generateMerkleRoot,
    leafOf
};