import 'package:flutter/material.dart';

/// Parses simple HTML tags (<b>, <i>, <strong>, <em>) and returns a list of
/// [InlineSpan] for use in [RichText]. Use on plan & trip description display only.
List<InlineSpan> parseSimpleHtmlToSpans(String html, TextStyle baseStyle) {
  if (html.isEmpty) return [];
  final spans = <InlineSpan>[];
  int i = 0;
  while (i < html.length) {
    final rest = html.substring(i);
    final openB = rest.startsWith('<b>') || rest.startsWith('<strong>');
    final openI = rest.startsWith('<i>') || rest.startsWith('<em>');
    final closeB = rest.startsWith('</b>') || rest.startsWith('</strong>');
    final closeI = rest.startsWith('</i>') || rest.startsWith('</em>');

    if (openB) {
      final len = rest.startsWith('<b>') ? 3 : 8;
      final closeTag = rest.startsWith('<b>') ? '</b>' : '</strong>';
      i += len;
      final end = html.indexOf(closeTag, i);
      if (end == -1) {
        spans.add(TextSpan(text: html.substring(i), style: baseStyle));
        break;
      }
      final segment = html.substring(i, end);
      spans.add(TextSpan(
        text: segment,
        style: baseStyle.copyWith(fontWeight: FontWeight.bold),
      ));
      i = end + closeTag.length;
      continue;
    }
    if (openI) {
      final len = rest.startsWith('<i>') ? 3 : 4;
      final closeTag = rest.startsWith('<i>') ? '</i>' : '</em>';
      i += len;
      final end = html.indexOf(closeTag, i);
      if (end == -1) {
        spans.add(TextSpan(text: html.substring(i), style: baseStyle));
        break;
      }
      final segment = html.substring(i, end);
      spans.add(TextSpan(
        text: segment,
        style: baseStyle.copyWith(fontStyle: FontStyle.italic),
      ));
      i = end + closeTag.length;
      continue;
    }
    if (closeB || closeI) {
      final len = closeB
          ? (rest.startsWith('</b>') ? 4 : 9)
          : (rest.startsWith('</i>') ? 4 : 5);
      i += len;
      continue;
    }
    final next = html.indexOf('<', i);
    if (next == -1) {
      spans.add(TextSpan(text: html.substring(i), style: baseStyle));
      break;
    }
    spans.add(TextSpan(text: html.substring(i, next), style: baseStyle));
    i = next;
  }
  return spans;
}

/// Returns a [RichText] widget that displays [html] with simple bold/italic
/// markup applied. Use for plan & trip description; builder can show raw text.
Widget buildSimpleHtmlText(String html, TextStyle baseStyle) {
  final spans = parseSimpleHtmlToSpans(html, baseStyle);
  if (spans.isEmpty) return const SizedBox.shrink();
  return RichText(
    textAlign: TextAlign.left,
    text: TextSpan(style: baseStyle, children: spans),
  );
}
