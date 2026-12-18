package expo.modules.isabelstatement

import android.graphics.pdf.PdfRenderer
import android.net.Uri
import android.os.Build
import android.os.ParcelFileDescriptor
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import kotlin.math.abs

class IsabelStatementModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("IsabelStatement")
    AsyncFunction("extract") { uri: String ->
      if (Build.VERSION.SDK_INT < 35) {
        throw IllegalStateException("PDF text import requires Android 15 or newer. Use a transaction export instead.")
      }
      val context = appContext.reactContext ?: throw IllegalStateException("App unavailable")
      val source = Uri.parse(uri)
      require(source.scheme == "file") { "Select a downloaded statement." }
      val file = File(source.path ?: "").canonicalFile
      val cache = context.cacheDir.canonicalFile
      require(file.path.startsWith(cache.path + File.separator) && file.isFile && file.length() in 1L..10_000_000L) {
        "Invalid statement file."
      }
      extractText(file)
    }
  }

  private data class Cell(val x: Float, val y: Float, val text: String)

  @android.annotation.TargetApi(35)
  private fun extractText(file: File): String {
    val descriptor = ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY)
    val renderer = try { PdfRenderer(descriptor) }
    catch (error: Exception) { descriptor.close(); throw IllegalArgumentException("PDF could not be opened. Use an unlocked statement.") }
    return renderer.use { document ->
      require(document.pageCount <= 50) { "Choose a statement of 50 pages or fewer." }
      val result = StringBuilder()
      for (pageIndex in 0 until document.pageCount) {
        document.openPage(pageIndex).use { page ->
          val cells = mutableListOf<Cell>()
          for (block in page.textContents) {
            val bounds = block.bounds
            val lines = block.text.lines().filter { it.isNotBlank() }
            if (bounds.size == lines.size) {
              for (i in lines.indices) {
                cells.add(Cell(bounds[i].left, bounds[i].centerY(), lines[i].trim()))
              }
            } else if (bounds.size == 1 && lines.size == 1) {
              cells.add(Cell(bounds[0].left, bounds[0].centerY(), lines[0].trim()))
            } // Multiline blocks with ambiguous coordinates are not guessed.
          }
          val sorted = cells.sortedWith(compareBy<Cell> { it.y }.thenBy { it.x })
          val row = mutableListOf<Cell>()
          fun flush() {
            if (row.isNotEmpty()) {
              result.append(row.sortedBy { it.x }.joinToString("\t") { it.text }).append('\n')
              row.clear()
            }
          }
          for (cell in sorted) {
            if (row.isNotEmpty() && abs(cell.y - row.first().y) > 4f) flush()
            row.add(cell)
          }
          flush()
          require(result.length <= 1_000_000) { "Statement text is too long." }
        }
        result.append('\n')
      }
      result.toString()
    }
  }
}
