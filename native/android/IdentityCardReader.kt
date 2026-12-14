package eu.keloid.nfc

import android.nfc.Tag

/**
 * Les documents d'identité n'exposent pas tous les mêmes fichiers ni les mêmes
 * mécanismes d'accès. Chaque pays/type de document doit avoir un lecteur audité.
 * Le registre refuse les cartes inconnues au lieu d'inventer des données.
 */
interface IdentityCardReader {
    fun supports(tag: Tag, atrOrHistoricalBytes: ByteArray?): Boolean

    suspend fun read(
        tag: Tag,
        accessSecretProvider: suspend (AccessControl) -> CharArray?
    ): AuthenticatedIdentity
}

enum class AccessControl {
    PIN,
    CAN,
    MRZ,
    PACE,
    NONE
}

data class AuthenticatedIdentity(
    val firstName: String,
    val lastName: String,
    val birthDate: String,
    val issuerCountry: String,
    val documentAuthentic: Boolean,
    val chipAuthenticated: Boolean,
    val accessControl: AccessControl
)

class IdentityCardReaderRegistry(
    private val readers: List<IdentityCardReader>
) {
    suspend fun read(
        tag: Tag,
        historicalBytes: ByteArray?,
        accessSecretProvider: suspend (AccessControl) -> CharArray?
    ): AuthenticatedIdentity {
        val reader = readers.firstOrNull { it.supports(tag, historicalBytes) }
            ?: throw UnsupportedOperationException(
                "Ce type de carte d'identité NFC n'est pas encore pris en charge par Kelo ID."
            )
        return reader.read(tag, accessSecretProvider)
    }
}
