package eu.keloid.nfc

import org.json.JSONObject
import java.time.Instant

class NfcProofBuilder(
    private val signingKeyManager: NfcSigningKeyManager
) {
    fun build(subjectDid: String, identity: AuthenticatedIdentity): NativeProof {
        require(identity.documentAuthentic) { "Le document n'est pas authentifié" }
        require(identity.chipAuthenticated) { "La puce n'est pas authentifiée" }

        val payload = JSONObject()
            .put("version", 1)
            .put("subjectDid", subjectDid)
            .put("firstName", identity.firstName)
            .put("lastName", identity.lastName)
            .put("birthDate", identity.birthDate)
            .put("issuerCountry", identity.issuerCountry)
            .put("documentAuthentic", true)
            .put("chipAuthenticated", true)
            .put("accessControl", identity.accessControl.name.lowercase())
            .put("readAt", Instant.now().toString())
            .toString()

        val signed = signingKeyManager.sign(payload.toByteArray(Charsets.UTF_8))
        return NativeProof(
            payload = payload,
            signature = signed.signatureBase64,
            algorithm = signed.algorithm,
            keyId = signed.keyId
        )
    }
}

data class NativeProof(
    val payload: String,
    val signature: String,
    val algorithm: String,
    val keyId: String
)
