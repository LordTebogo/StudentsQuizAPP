package com.arounus.student

import org.json.JSONArray
import org.json.JSONObject
import java.text.Normalizer
import java.time.Instant
import java.time.LocalDateTime
import java.time.ZoneId
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter
import java.util.Locale

internal fun JSONArray?.objects(): List<JSONObject> =
    if (this == null) emptyList() else (0 until length()).mapNotNull { optJSONObject(it) }

internal fun learnerSearchMatches(query: String, vararg values: String): Boolean {
    fun words(value: String) = Normalizer.normalize(value, Normalizer.Form.NFKD)
        .replace(Regex("\\p{M}"), "").lowercase(Locale.ROOT)
        .replace(Regex("[^\\p{L}\\p{N}]+"), " ").trim()
    val searchable = words(values.joinToString(" "))
    return words(query).split(' ').filter(String::isNotBlank).all(searchable::contains)
}

internal fun assessmentType(item: JSONObject): String = when (item.optString("assessment_type")) {
    "test" -> "test"
    "exam" -> "exam"
    else -> "quiz"
}

internal fun assessmentLabel(type: String) = when (type) {
    "test" -> "Test"
    "exam" -> "Examination"
    "lesson" -> "Video lesson"
    else -> "Quiz"
}

internal data class LearnerProgress(val total: Int, val completed: Int, val lessons: Int)

internal fun learnerProgress(modules: List<JSONObject>, results: List<JSONObject>): LearnerProgress {
    val byCode = modules.associateBy { it.optString("module_code") }
    val completed = results.mapNotNull { result ->
        val module = byCode[result.optString("module_code")] ?: return@mapNotNull null
        val id = result.optInt("quiz_id")
        if (id <= 0) return@mapNotNull null
        val index = module.optJSONArray("search_items")
        if (index != null && index.objects().none { it.optInt("id") == id && it.optString("type") != "lesson" })
            return@mapNotNull null
        module.optString("module_code") to id
    }.toSet().size
    return LearnerProgress(modules.sumOf { it.optInt("quiz_count").coerceAtLeast(0) }, completed,
        modules.sumOf { it.optInt("lesson_count").coerceAtLeast(0) })
}

internal fun learnerTimestamp(value: String): Long =
    runCatching { Instant.parse(value).toEpochMilli() }.getOrElse {
        runCatching { LocalDateTime.parse(value).toInstant(ZoneOffset.UTC).toEpochMilli() }.getOrDefault(0L)
    }

internal fun learnerDate(value: String): String {
    val timestamp = learnerTimestamp(value)
    if (timestamp == 0L) return ""
    return DateTimeFormatter.ofPattern("d MMM yyyy", Locale.forLanguageTag("en-ZA"))
        .withZone(ZoneId.of("Africa/Johannesburg")).format(Instant.ofEpochMilli(timestamp))
}
