package eu.keloid.nfc

import android.nfc.Tag
import android.nfc.tech.IsoDep
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

class IsoDepTransport(private val tag: Tag) : AutoCloseable {
    private val isoDep: IsoDep = IsoDep.get(tag)
        ?: throw IllegalArgumentException("Cette carte ne prend pas en charge ISO-DEP")

    suspend fun connect(timeoutMs: Int = 10_000) = withContext(Dispatchers.IO) {
        isoDep.timeout = timeoutMs
        isoDep.connect()
    }

    suspend fun transceive(apdu: ByteArray): ByteArray = withContext(Dispatchers.IO) {
        check(isoDep.isConnected) { "La carte NFC n'est pas connectée" }
        isoDep.transceive(apdu)
    }

    fun supportsExtendedLength(): Boolean = isoDep.isExtendedLengthApduSupported

    override fun close() {
        runCatching { isoDep.close() }
    }
}
