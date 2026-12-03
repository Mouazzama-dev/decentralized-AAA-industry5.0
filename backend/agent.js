import 'reflect-metadata'
import 'dotenv/config'
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'fs'
import { dirname } from 'path'

import { createAgent } from '@veramo/core'
import { DIDManager } from '@veramo/did-manager'
import { EthrDIDProvider } from '@veramo/did-provider-ethr'
import { KeyManager } from '@veramo/key-manager'
import { KeyManagementSystem, SecretBox } from '@veramo/kms-local'
import { CredentialPlugin } from '@veramo/credential-w3c'
import { CredentialProviderJWT } from '@veramo/credential-jwt'
import { DIDResolverPlugin } from '@veramo/did-resolver'
import { getResolver as ethrDidResolver } from 'ethr-did-resolver'
import { getResolver as webDidResolver } from 'web-did-resolver'
import { KeyStoreJson, DIDStoreJson, PrivateKeyStoreJson } from '@veramo/data-store-json'

const KMS_SECRET_KEY = process.env.KMS_SECRET_KEY
if (!KMS_SECRET_KEY) {
    throw new Error(
        'KMS_SECRET_KEY is not set. Set it in the environment (.env) — the old ' +
        'hardcoded value was committed to git and is considered public.'
    )
}
const SEPOLIA_RPC = process.env.RPC || 'https://ethereum-sepolia-rpc.publicnode.com'
const STORE_FILE = process.env.VERAMO_STORE || './data/veramo-store.json'

// Load or initialise the JSON identity store
let store = { dids: {}, keys: {}, privateKeys: {}, credentials: {}, presentations: {} }
try {
    if (existsSync(STORE_FILE)) {
        store = JSON.parse(readFileSync(STORE_FILE, 'utf8'))
    }
} catch {}

const saveStore = () => {
    try {
        mkdirSync(dirname(STORE_FILE), { recursive: true })
        writeFileSync(STORE_FILE, JSON.stringify(store))
    } catch {}
}

// data-store-json calls notifyUpdate(oldState, newState) after every write.
// We use it to flush changes to disk immediately so nothing is lost on crash.
store.notifyUpdate = async (_old, newState) => {
    Object.assign(store, newState)
    saveStore()
}

setInterval(saveStore, 5000).unref()
process.on('SIGTERM', saveStore)

export const agent = createAgent({
    plugins: [
        new KeyManager({
            store: new KeyStoreJson(store),
            kms: {
                local: new KeyManagementSystem(
                    new PrivateKeyStoreJson(store, new SecretBox(KMS_SECRET_KEY))
                ),
            },
        }),

        new DIDManager({
            store: new DIDStoreJson(store),
            defaultProvider: 'did:ethr:sepolia',
            providers: {
                'did:ethr:sepolia': new EthrDIDProvider({
                    defaultKms: 'local',
                    network: 'sepolia',
                    rpcUrl: SEPOLIA_RPC,
                }),
            },
        }),

        new DIDResolverPlugin({
            ...ethrDidResolver({
                networks: [
                    {
                        name: 'sepolia',
                        chainId: 11155111,
                        rpcUrl: SEPOLIA_RPC,
                        registry: '0x03d5003bf0e79C5F5223588F347ebA39AfbC3818',
                    },
                ],
            }),
            ...webDidResolver(),
        }),

        new CredentialPlugin({
            credentialProviders: [new CredentialProviderJWT()],
        }),
    ],
})
