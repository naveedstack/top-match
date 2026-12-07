"use client";

import { useMemo, useSyncExternalStore } from "react";
import DOMPurify from "dompurify";

import { cn } from "@/lib/cn";
import { looksLikeHtml, plainTextFromRichText } from "@/lib/rich-text";

const ALLOWED_TAGS = ["p", "br", "strong", "em", "b", "i", "ul", "ol", "li", "h2", "h3", "blockquote"];

type RichTextContentProps = {
  html: string;
  className?: string;
};

function subscribeNever() {
  return () => {};
}

export function RichTextContent({ html, className }: RichTextContentProps) {
  // DOMPurify needs the browser DOM, so the server and hydration render plain text and the
  // client sanitizes during render. Sanitizing in an effect re-rendered after every change;
  // under the live job preview that piled up while typing until React's nested-update limit.
  const isClient = useSyncExternalStore(subscribeNever, () => true, () => false);
  const markup = useMemo(
    () =>
      isClient && looksLikeHtml(html)
        ? DOMPurify.sanitize(html, { ALLOWED_TAGS, ALLOWED_ATTR: [] })
        : null,
    [isClient, html],
  );

  if (!looksLikeHtml(html) || markup === null) {
    return (
      <p className={cn("whitespace-pre-wrap break-words", className)}>
        {looksLikeHtml(html) ? plainTextFromRichText(html) : html}
      </p>
    );
  }

  return (
    <div
      className={cn("rich-text break-words", className)}
      dangerouslySetInnerHTML={{ __html: markup }}
    />
  );
}
