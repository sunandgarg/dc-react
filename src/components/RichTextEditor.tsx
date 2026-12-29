import { useEditor, EditorContent, Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Underline from "@tiptap/extension-underline";
import { LeadCaptureLink } from "@/components/admin/LeadCaptureLink";
import TextAlign from "@tiptap/extension-text-align";
import Placeholder from "@tiptap/extension-placeholder";
import { Table } from "@tiptap/extension-table";
import { TableRow } from "@tiptap/extension-table-row";
import { TableHeader } from "@tiptap/extension-table-header";
import { TableCell } from "@tiptap/extension-table-cell";
import { FontSize, TextStyle } from "@tiptap/extension-text-style";
import { Color } from "@tiptap/extension-color";
import { Highlight } from "@tiptap/extension-highlight";
import { Mathematics } from "@tiptap/extension-mathematics";
import {
  Bold, Italic, Underline as UnderlineIcon, Heading1, Heading2, Heading3, Heading4, Heading5, Heading6,
  AlignLeft, AlignCenter, AlignRight, AlignJustify, List, ListOrdered, Quote, Link as LinkIcon,
  Image as ImageIcon, Table as TableIcon, Minus, Code2, Maximize2, RemoveFormatting, Strikethrough,
  ChevronDown, Palette, Highlighter, Eye, Pencil, FileText, Trash2, Pilcrow, Undo2, Redo2, Loader2, Sigma, type LucideIcon,
} from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { RichText } from "@/components/detail/RichText";
import { InternalLinkPicker } from "@/components/admin/InternalLinkPicker";
import { ImageUploadField } from "@/components/admin/ImageUploadField";
import { ResizableImage, normalizeImageAlignment, normalizeImageWidth, type ImageAlignment } from "@/components/admin/ResizableImage";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { backendClient } from "@/integrations/backend/client";
import { optimizeImageFile } from "@/lib/imageOptimizer";
import { toast } from "sonner";
import { DocumentNode } from "@/components/admin/DocumentNode";
import { normalizePastedMathHtml } from "@/lib/articleMath";
import { normalizeArticleLinkUrl } from "@/lib/articleContentLinks";

interface RichTextEditorProps {
  label?: string;
  value: string;
  onChange: (value: string) => void;
  rows?: number;
  placeholder?: string;
  bare?: boolean;
  autoGrow?: boolean;
  allowLeadLinks?: boolean;
}

type HeadingLevel = 1 | 2 | 3 | 4 | 5 | 6;
type EditorLinkSelection = { from: number; to: number };

export function applyBlockHeading(editor: Editor, level: HeadingLevel) {
  return editor.chain().focus().toggleHeading({ level }).run();
}

const inlineHeadingSizes: Record<HeadingLevel, string> = {
  1: "2rem",
  2: "1.5rem",
  3: "1.25rem",
  4: "1.125rem",
  5: "1rem",
  6: "0.875rem",
};

const safeInlineImageTypes = new Set(["image/avif", "image/gif", "image/jpeg", "image/png", "image/webp"]);

async function uploadInlineImage(rawFile: File): Promise<string> {
  if (!safeInlineImageTypes.has(rawFile.type)) throw new Error("Use a PNG, JPG, WebP, GIF, or AVIF image");
  const file = rawFile.type === "image/gif" ? rawFile : await optimizeImageFile(rawFile);
  if (file.size > 8 * 1024 * 1024) throw new Error("Images in content cannot exceed 8 MB");
  const ext = file.name.split(".").pop() || "webp";
  const path = `editor/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const { error } = await backendClient.storage.from("admin-uploads").upload(path, file, {
    cacheControl: "31536000",
    upsert: false,
    contentType: file.type,
  });
  if (error) throw error;
  return backendClient.storage.from("admin-uploads").getPublicUrl(path).data.publicUrl;
}

export function applySelectionAwareHeading(editor: Editor, level: HeadingLevel) {
  const { selection } = editor.state;
  const { $from, $to, empty } = selection;
  const isSingleTextBlock = $from.sameParent($to) && $from.parent.isTextblock;
  const isWholeTextBlock = isSingleTextBlock
    && $from.parentOffset === 0
    && $to.parentOffset === $from.parent.content.size;

  if (empty || !isSingleTextBlock || isWholeTextBlock) {
    return applyBlockHeading(editor, level);
  }

  return editor.chain().focus().setFontSize(inlineHeadingSizes[level]).setBold().run();
}

export const normalizeEditorLinkUrl = normalizeArticleLinkUrl;

export function applyEditorLink(editor: Editor, value: string, displayText: string, selection?: EditorLinkSelection | null, leadCapture = false, skipLeadGate = false) {
  const docEnd = editor.state.doc.content.size;
  if (selection && selection.from >= 0 && selection.to <= docEnd && selection.from <= selection.to) {
    editor.commands.setTextSelection(selection);
  }
  const href = normalizeEditorLinkUrl(value);
  if (!href) return editor.chain().focus().extendMarkRange("link").unsetLink().run();
  const attrs = { href, leadCapture, skipLeadGate };
  if (editor.state.selection.empty && editor.isActive("link")) {
    return editor.chain().focus().extendMarkRange("link").setMark("link", attrs).run();
  }
  if (editor.state.selection.empty) {
    const text = displayText.trim();
    if (!text) return false;
    return editor.chain().focus().insertContent({
      type: "text",
      text,
      marks: [{ type: "link", attrs }],
    }).run();
  }
  return editor.chain().focus().extendMarkRange("link").setMark("link", attrs).run();
}

/**
 * TipTap-based WYSIWYG editor. Outputs HTML. Renders bold as bold, headings as headings,
 * tables as tables in real-time. Toolbar mirrors the requested layout.
 */
export function RichTextEditor({ label, value, onChange, rows = 6, placeholder, bare = false, autoGrow = false, allowLeadLinks = false }: RichTextEditorProps) {
  const [reservedHeight, setReservedHeight] = useState<number | null>(null);
  const fullscreen = reservedHeight !== null;
  const previousFullscreen = useRef(false);
  const [previewMode, setPreviewMode] = useState(false);
  const [inlineUploads, setInlineUploads] = useState(0);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<Editor | null>(null);
  const lastEmittedHtml = useRef(value || "");

  const insertImageFiles = async (files: File[], position?: number) => {
    const accepted = files.filter((file) => safeInlineImageTypes.has(file.type));
    if (!accepted.length) {
      toast.error("Drop or paste a PNG, JPG, WebP, GIF, or AVIF image");
      return;
    }
    setInlineUploads((count) => count + accepted.length);
    let insertAt = position;
    try {
      for (const file of accepted) {
        const src = await uploadInlineImage(file);
        const currentEditor = editorRef.current;
        if (!currentEditor) return;
        const content = {
          type: "image",
          attrs: {
            src,
            alt: file.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " "),
            width: 100,
            align: "center",
          },
        };
        if (typeof insertAt === "number") {
          const positionInDocument = Math.min(Math.max(insertAt, 0), currentEditor.state.doc.content.size);
          currentEditor.chain().focus().insertContentAt(positionInDocument, content).run();
          insertAt = positionInDocument + 1;
        } else {
          currentEditor.chain().focus().insertContent(content).run();
        }
      }
      toast.success(`${accepted.length} image${accepted.length === 1 ? "" : "s"} uploaded`);
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : "Image upload failed");
    } finally {
      setInlineUploads((count) => Math.max(0, count - accepted.length));
    }
  };

  const editor = useEditor({
    extensions: [
      StarterKit.configure({ heading: { levels: [1, 2, 3, 4, 5, 6] }, link: false, underline: false }),
      Underline,
      TextStyle,
      FontSize,
      Color,
      Highlight.configure({ multicolor: true }),
      LeadCaptureLink.configure({ openOnClick: false, HTMLAttributes: { class: "text-primary underline" } }),
      ResizableImage.configure({ HTMLAttributes: { class: "rounded-lg max-w-full my-2" } }),
      DocumentNode,
      Mathematics.configure({ katexOptions: { throwOnError: false, trust: false } }),
      TextAlign.configure({ types: ["heading", "paragraph"] }),
      Placeholder.configure({ placeholder: placeholder || "Start typing…" }),
      Table.configure({ resizable: true, HTMLAttributes: { class: "border-collapse w-full my-2" } }),
      TableRow,
      TableHeader.configure({ HTMLAttributes: { class: "border border-border bg-muted/50 p-2 text-left font-semibold" } }),
      TableCell.configure({ HTMLAttributes: { class: "border border-border p-2" } }),
    ],
    content: value || "",
    editorProps: {
      attributes: {
        class: "prose prose-sm max-w-none focus:outline-none px-3 py-2 min-h-[120px] !select-text cursor-text",
        role: "textbox",
        "aria-multiline": "true",
      },
      handlePaste: (view, event) => {
        const files = Array.from(event.clipboardData?.files || []);
        if (files.some((file) => safeInlineImageTypes.has(file.type))) {
          event.preventDefault();
          void insertImageFiles(files, view.state.selection.from);
          return true;
        }
        const pasted = event.clipboardData?.getData("text/plain")?.trim() || "";
        const latex = pasted.match(/^\$\$([\s\S]+)\$\$$|^\\\[([\s\S]+)\\\]$|^\\\(([\s\S]+)\\\)$|^\$([^$\n]+)\$$/)?.slice(1).find(Boolean)?.trim();
        if (!latex || event.clipboardData?.getData("text/html")) return false;
        event.preventDefault();
        editorRef.current?.chain().focus().insertContent({ type: /^\$[^$]/.test(pasted) || pasted.startsWith("\\(") ? "inlineMath" : "blockMath", attrs: { latex } }).run();
        return true;
      },
      transformPastedHTML: normalizePastedMathHtml,
      handleDrop: (view, event, _slice, moved) => {
        if (moved) return false;
        const files = Array.from(event.dataTransfer?.files || []);
        if (!files.some((file) => safeInlineImageTypes.has(file.type))) return false;
        event.preventDefault();
        const position = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos;
        void insertImageFiles(files, position);
        return true;
      },
    },
    onCreate: ({ editor }) => { editorRef.current = editor; },
    onUpdate: ({ editor }) => {
      const html = editor.getHTML();
      lastEmittedHtml.current = html;
      onChange(html);
    },
  });

  useEffect(() => {
    editorRef.current = editor;
    return () => { if (editorRef.current === editor) editorRef.current = null; };
  }, [editor]);

  // Sync a genuinely external record change without resetting the writer's
  // selection when the parent echoes the HTML emitted by this editor.
  useEffect(() => {
    if (!editor) return;
    const nextValue = value || "";
    if (nextValue === lastEmittedHtml.current) return;
    if (nextValue !== editor.getHTML()) editor.commands.setContent(nextValue, { emitUpdate: false });
    lastEmittedHtml.current = nextValue;
  }, [value, editor]);

  useEffect(() => {
    if (!fullscreen) return;
    const exitFullscreen = (event: KeyboardEvent) => {
      if (event.key === "Escape" && event.target instanceof Element &&
          event.target.closest('[role="dialog"]') === wrapperRef.current?.closest('[role="dialog"]')) {
        setReservedHeight(null);
      }
    };
    window.addEventListener("keydown", exitFullscreen);
    return () => window.removeEventListener("keydown", exitFullscreen);
  }, [fullscreen]);

  useLayoutEffect(() => {
    if (previousFullscreen.current === fullscreen) return;
    previousFullscreen.current = fullscreen;
    if (editor && !previewMode) {
      editor.view.focus();
      const { node } = editor.view.domAtPos(editor.state.selection.head);
      const block = node instanceof Element ? node : node.parentElement;
      // Native scrolling accounts for page zoom when the caret moves between scroll containers.
      block?.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" });
      editor.commands.scrollIntoView();
    }
  }, [editor, fullscreen, previewMode]);

  if (!editor) return null;

  const toggleFullscreen = (next: boolean) => {
    // Keep the article's place in the form while its editor is fixed to the viewport.
    setReservedHeight(next ? wrapperRef.current?.offsetHeight ?? 0 : null);
  };

  return (
    <div style={fullscreen ? { height: reservedHeight } : undefined}>
      <div ref={wrapperRef} data-editor-fullscreen={fullscreen || undefined} className={fullscreen ? "fixed inset-0 z-[100] !m-0 flex flex-col bg-background p-4" : ""}>
        {label && !bare && <label className="text-xs font-medium text-muted-foreground">{label}</label>}
        <div className={`mt-1 overflow-hidden rounded-lg border border-border bg-card focus-within:ring-2 focus-within:ring-ring/40 ${fullscreen ? "flex-1 flex flex-col" : ""}`}>
          <Toolbar editor={editor} fullscreen={fullscreen} setFullscreen={toggleFullscreen} previewMode={previewMode} setPreviewMode={setPreviewMode} allowLeadLinks={allowLeadLinks} />
          <div
            className={fullscreen ? "flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain [scrollbar-gutter:stable]" : autoGrow ? "flex min-h-[320px] flex-col" : "overflow-y-auto"}
            style={!fullscreen && !autoGrow ? { maxHeight: `${Math.max(rows, 4) * 32 + 60}px` } : undefined}
          >
            {previewMode ? (
              <div className="px-4 py-3 bg-background">
                <RichText html={value} />
                {!value?.trim() && <p className="text-xs text-muted-foreground italic">Nothing to preview yet.</p>}
              </div>
            ) : (
              <div className="relative flex flex-auto flex-col !select-text">
                <EditorContent editor={editor} className="flex flex-auto flex-col [&>.ProseMirror]:flex-auto" />
                {inlineUploads > 0 && (
                  <div className="absolute right-3 top-3 flex items-center gap-2 rounded-md border border-border bg-background px-2.5 py-1.5 text-xs font-medium shadow-sm">
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
                    Uploading {inlineUploads} image{inlineUploads === 1 ? "" : "s"}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

const headingTools: ReadonlyArray<[HeadingLevel, LucideIcon]> = [
  [1, Heading1], [2, Heading2], [3, Heading3], [4, Heading4], [5, Heading5], [6, Heading6],
];

function Btn({ icon: Icon, title, onClick, active }: {
  icon: LucideIcon;
  title: string;
  onClick: () => void;
  active?: boolean;
}) {
  return (
    <button
      type="button"
      onMouseDown={event => event.preventDefault()}
      onClick={onClick}
      title={title}
      className={`p-1.5 rounded transition-colors ${active ? "bg-primary/15 text-primary" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`}
    >
      <Icon className="w-3.5 h-3.5" />
    </button>
  );
}

function Toolbar({ editor, fullscreen, setFullscreen, previewMode, setPreviewMode, allowLeadLinks }: { editor: Editor; fullscreen: boolean; setFullscreen: (v: boolean) => void; previewMode: boolean; setPreviewMode: (v: boolean) => void; allowLeadLinks: boolean }) {
  const [tableOpen, setTableOpen] = useState(false);
  const [docDialog, setDocDialog] = useState(false);
  const [docTitle, setDocTitle] = useState("");
  const [docImages, setDocImages] = useState<string[]>([]);
  const [docPdf, setDocPdf] = useState("");
  const [docUploading, setDocUploading] = useState(false);
  const [linkDialog, setLinkDialog] = useState(false);
  const [imageDialog, setImageDialog] = useState(false);
  const [linkUrl, setLinkUrl] = useState("");
  const [linkText, setLinkText] = useState("");
  const [linkLeadCapture, setLinkLeadCapture] = useState(false);
  const [imgUrl, setImgUrl] = useState("");
  const [imgAlt, setImgAlt] = useState("");
  const [imgWidth, setImgWidth] = useState(100);
  const [imgAlign, setImgAlign] = useState<ImageAlignment>("center");
  const [editingImage, setEditingImage] = useState(false);
  const [, setEditorVersion] = useState(0);
  const [internalPickerOpen, setInternalPickerOpen] = useState(false);
  const [mathDialog, setMathDialog] = useState(false);
  const [mathLatex, setMathLatex] = useState("");
  const linkSelectionRef = useRef<EditorLinkSelection | null>(null);

  useEffect(() => {
    const refresh = () => setEditorVersion((version) => version + 1);
    editor.on("selectionUpdate", refresh);
    editor.on("transaction", refresh);
    return () => {
      editor.off("selectionUpdate", refresh);
      editor.off("transaction", refresh);
    };
  }, [editor]);

  const openLink = () => {
    const previous = editor.getAttributes("link").href || "";
    const { from, to, empty } = editor.state.selection;
    linkSelectionRef.current = { from, to };
    const selectedText = empty ? "" : editor.state.doc.textBetween(from, to, " ");
    setLinkUrl(previous || "https://");
    setLinkLeadCapture(allowLeadLinks && editor.getAttributes("link").skipLeadGate !== true);
    setLinkText(selectedText);
    setLinkDialog(true);
  };

  const applyLink = () => {
    applyEditorLink(editor, linkUrl, linkText, linkSelectionRef.current, linkLeadCapture, allowLeadLinks && !linkLeadCapture);
    linkSelectionRef.current = null;
    setLinkDialog(false);
  };

  const openImage = () => {
    setImgUrl("");
    setImgAlt("");
    setImgWidth(100);
    setImgAlign("center");
    setEditingImage(false);
    setImageDialog(true);
  };
  const openImageEditor = () => {
    const attributes = editor.getAttributes("image");
    setImgUrl(String(attributes.src || ""));
    setImgAlt(String(attributes.alt || ""));
    setImgWidth(normalizeImageWidth(attributes.width));
    setImgAlign(normalizeImageAlignment(attributes.align));
    setEditingImage(true);
    setImageDialog(true);
  };
  const applyImage = () => {
    if (!imgUrl) return;
    const attributes = { src: imgUrl, alt: imgAlt, width: normalizeImageWidth(imgWidth), align: normalizeImageAlignment(imgAlign) };
    if (editingImage && editor.isActive("image")) editor.chain().focus().updateAttributes("image", attributes).run();
    else editor.chain().focus().insertContent({ type: "image", attrs: attributes }).run();
    setImageDialog(false);
  };

  const openDoc = () => { setDocTitle(""); setDocImages([]); setDocPdf(""); setDocDialog(true); };
  const handleDocUpload = async (files: FileList | null) => {
    if (!files || !files.length) return;
    const selected = Array.from(files);
    const pdfs = selected.filter(file => file.type === "application/pdf" || /\.pdf$/i.test(file.name));
    if (pdfs.length && (selected.length !== 1 || docImages.length)) { toast.error("Choose one PDF, or image pages - not both"); return; }
    if (docPdf) { toast.error("Remove the selected PDF before uploading another document"); return; }
    if (selected.some(file => file.size > 20 * 1024 * 1024)) { toast.error("Documents cannot exceed 20 MB"); return; }
    if (!pdfs.length && selected.some(file => !safeInlineImageTypes.has(file.type))) { toast.error("Upload a PDF, JPG, PNG, WebP, GIF or AVIF"); return; }
    setDocUploading(true);
    try {
      if (pdfs.length) {
        const path = `editor/documents/${crypto.randomUUID()}.pdf`;
        const { error } = await backendClient.storage.from("admin-uploads").upload(path, pdfs[0], { upsert: false, contentType: "application/pdf" });
        if (error) throw error;
        setDocPdf(backendClient.storage.from("admin-uploads").getPublicUrl(path).data.publicUrl);
        if (!docTitle) setDocTitle(pdfs[0].name.replace(/\.pdf$/i, ""));
        toast.success("PDF validated and optimized. Save the content after inserting it.");
        return;
      }
      const urls: string[] = [];
      for (const raw of Array.from(files)) {
        const file = await optimizeImageFile(raw);
        const ext = file.name.split(".").pop() || "webp";
        const path = `editor/doc-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
        const { error } = await backendClient.storage.from("admin-uploads").upload(path, file, { cacheControl: "3600", upsert: false, contentType: file.type });
        if (error) throw error;
        const { data: pub } = backendClient.storage.from("admin-uploads").getPublicUrl(path);
        urls.push(pub.publicUrl);
      }
      setDocImages((prev) => [...prev, ...urls]);
    } catch (e: any) {
      toast.error(e.message || "Upload failed");
    } finally { setDocUploading(false); }
  };
  const applyDoc = () => {
    if (docUploading || (!docImages.length && !docPdf)) return;
    editor.chain().focus().insertContent([{ type: "documentViewer", attrs: { title: docTitle, pdf: docPdf, images: docImages } }, { type: "paragraph" }]).run();
    setDocDialog(false);
  };

  const insertTable = (rows: number, cols: number) => {
    editor.chain().focus().insertTable({ rows, cols, withHeaderRow: true }).run();
    setTableOpen(false);
  };

  return (
    <div className="sticky top-0 z-20 flex shrink-0 flex-wrap items-center gap-0.5 border-b border-border bg-background/95 px-2 py-1.5 backdrop-blur">
      <Btn icon={Undo2} title="Undo" onClick={() => editor.chain().focus().undo().run()} />
      <Btn icon={Redo2} title="Redo" onClick={() => editor.chain().focus().redo().run()} />
      <span className="w-px h-4 bg-border mx-1" />
      <Btn icon={Bold} title="Bold" active={editor.isActive("bold")} onClick={() => editor.chain().focus().toggleBold().run()} />
      <Btn icon={Italic} title="Italic" active={editor.isActive("italic")} onClick={() => editor.chain().focus().toggleItalic().run()} />
      <Btn icon={UnderlineIcon} title="Underline" active={editor.isActive("underline")} onClick={() => editor.chain().focus().toggleUnderline().run()} />
      <Btn icon={Strikethrough} title="Strike" active={editor.isActive("strike")} onClick={() => editor.chain().focus().toggleStrike().run()} />
      <span className="w-px h-4 bg-border mx-1" />
      <Btn icon={Pilcrow} title="Paragraph" active={editor.isActive("paragraph")} onClick={() => editor.chain().focus().setParagraph().run()} />
      {headingTools.map(([level, icon]) => (
        <Btn key={level} icon={icon}
          title={`Heading ${level}: selected text, or the current paragraph when no text is selected`}
          active={editor.isActive("heading", { level })}
          onClick={() => applySelectionAwareHeading(editor, level)}
        />
      ))}
      <span className="w-px h-4 bg-border mx-1" />
      <Btn icon={AlignLeft} title="Align left" active={editor.isActive({ textAlign: "left" })} onClick={() => editor.chain().focus().setTextAlign("left").run()} />
      <Btn icon={AlignCenter} title="Align center" active={editor.isActive({ textAlign: "center" })} onClick={() => editor.chain().focus().setTextAlign("center").run()} />
      <Btn icon={AlignRight} title="Align right" active={editor.isActive({ textAlign: "right" })} onClick={() => editor.chain().focus().setTextAlign("right").run()} />
      <Btn icon={AlignJustify} title="Justify" active={editor.isActive({ textAlign: "justify" })} onClick={() => editor.chain().focus().setTextAlign("justify").run()} />
      <span className="w-px h-4 bg-border mx-1" />
      <Btn icon={ListOrdered} title="Numbered list" active={editor.isActive("orderedList")} onClick={() => editor.chain().focus().toggleOrderedList().run()} />
      <Btn icon={List} title="Bullet list" active={editor.isActive("bulletList")} onClick={() => editor.chain().focus().toggleBulletList().run()} />
      <span className="w-px h-4 bg-border mx-1" />
      <ColorPicker editor={editor} />
      <HighlightPicker editor={editor} />
      <span className="w-px h-4 bg-border mx-1" />
      <Btn icon={RemoveFormatting} title="Clear formatting" onClick={() => editor.chain().focus().unsetAllMarks().clearNodes().run()} />
      <Btn icon={Quote} title="Blockquote" active={editor.isActive("blockquote")} onClick={() => editor.chain().focus().toggleBlockquote().run()} />
      <Btn icon={LinkIcon} title="Insert / edit link" active={editor.isActive("link")} onClick={openLink} />
      <Btn icon={ImageIcon} title="Insert image" onClick={openImage} />
      <Btn icon={FileText} title="Insert document viewer (PDF or images)" onClick={openDoc} />
      <Btn icon={Sigma} title="Insert or edit equation" onClick={() => { setMathLatex(String(editor.getAttributes("blockMath").latex || editor.getAttributes("inlineMath").latex || "")); setMathDialog(true); }} />
      <span className="w-px h-4 bg-border mx-1" />
      <div className="relative">
        <button type="button" onClick={() => setTableOpen(o => !o)} className="p-1.5 rounded text-muted-foreground hover:bg-muted hover:text-foreground flex items-center" title="Table">
          <TableIcon className="w-3.5 h-3.5" />
          <ChevronDown className="w-3 h-3" />
        </button>
        {tableOpen && (
          <div className="absolute right-0 top-full mt-1 z-50 max-h-72 w-52 overflow-y-auto rounded-lg border border-border bg-card p-2 shadow-lg">
            <button type="button" className="w-full text-left text-xs px-2 py-1.5 hover:bg-muted rounded" onClick={() => insertTable(3, 3)}>Insert 3×3 table</button>
            <button type="button" className="w-full text-left text-xs px-2 py-1.5 hover:bg-muted rounded" onClick={() => insertTable(2, 4)}>Insert 2×4 table</button>
            <button type="button" className="w-full text-left text-xs px-2 py-1.5 hover:bg-muted rounded" onClick={() => insertTable(5, 5)}>Insert 5×5 table</button>
            <div className="border-t border-border my-1" />
            <button type="button" disabled={!editor.can().addRowAfter()} className="w-full text-left text-xs px-2 py-1.5 hover:bg-muted rounded disabled:opacity-40" onClick={() => editor.chain().focus().addRowAfter().run()}>Add row</button>
            <button type="button" disabled={!editor.can().addColumnAfter()} className="w-full text-left text-xs px-2 py-1.5 hover:bg-muted rounded disabled:opacity-40" onClick={() => editor.chain().focus().addColumnAfter().run()}>Add column</button>
            <button type="button" disabled={!editor.can().deleteRow()} className="w-full text-left text-xs px-2 py-1.5 hover:bg-muted rounded disabled:opacity-40" onClick={() => editor.chain().focus().deleteRow().run()}>Delete row</button>
            <button type="button" disabled={!editor.can().deleteColumn()} className="w-full text-left text-xs px-2 py-1.5 hover:bg-muted rounded disabled:opacity-40" onClick={() => editor.chain().focus().deleteColumn().run()}>Delete column</button>
            <button type="button" disabled={!editor.can().deleteTable()} className="w-full text-left text-xs px-2 py-1.5 hover:bg-muted rounded disabled:opacity-40 text-destructive" onClick={() => editor.chain().focus().deleteTable().run()}>Delete table</button>
          </div>
        )}
      </div>
      <Btn icon={Minus} title="Horizontal rule" onClick={() => editor.chain().focus().setHorizontalRule().run()} />
      <Btn icon={Code2} title="Code block" active={editor.isActive("codeBlock")} onClick={() => editor.chain().focus().toggleCodeBlock().run()} />
      <Btn icon={previewMode ? Pencil : Eye} title={previewMode ? "Back to editor" : "Preview as it appears on the site"} active={previewMode} onClick={() => setPreviewMode(!previewMode)} />
      <Btn icon={Maximize2} title={fullscreen ? "Exit fullscreen" : "Fullscreen"} active={fullscreen} onClick={() => setFullscreen(!fullscreen)} />

      <Dialog open={mathDialog} onOpenChange={setMathDialog}>
        <DialogContent className="max-w-lg">
          <DialogTitle>Insert equation</DialogTitle>
          <label htmlFor="article-equation-latex" className="text-sm font-medium">Equation in LaTeX</label>
          <textarea id="article-equation-latex" value={mathLatex} onChange={(event) => setMathLatex(event.target.value)} placeholder="F = G\\frac{m_1m_2}{r^2}" className="min-h-24 w-full rounded-md border border-border bg-background p-3 font-mono text-sm" />
          <div className="min-h-12 overflow-x-auto rounded-md border border-border p-3"><RichText html={mathLatex ? `<div data-type="block-math" data-latex="${mathLatex.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;")}"></div>` : ""} /></div>
          <button type="button" disabled={!mathLatex.trim()} className="rounded-md bg-primary px-4 py-2 text-primary-foreground disabled:opacity-50" onClick={() => {
            const latex = mathLatex.trim();
            if (editor.isActive("blockMath")) editor.chain().focus().updateBlockMath({ latex }).run();
            else if (editor.isActive("inlineMath")) editor.chain().focus().updateInlineMath({ latex }).run();
            else editor.chain().focus().insertContent({ type: "blockMath", attrs: { latex } }).run();
            setMathDialog(false);
          }}>Save equation</button>
        </DialogContent>
      </Dialog>

      {editor.isActive("image") && (
        <div className="mt-1 flex basis-full flex-wrap items-center gap-1 border-t border-border/70 pt-1.5">
          <span className="mr-1 text-[10px] font-bold uppercase text-muted-foreground">Image</span>
          <div className="flex overflow-hidden rounded-md border border-border" aria-label="Image size">
            {[35, 60, 85, 100].map((width) => (
              <button
                key={width}
                type="button"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => editor.chain().focus().updateAttributes("image", { width }).run()}
                className={`h-7 border-r border-border px-2 text-[11px] font-semibold last:border-r-0 ${normalizeImageWidth(editor.getAttributes("image").width) === width ? "bg-primary text-primary-foreground" : "bg-background text-muted-foreground hover:bg-muted"}`}
              >
                {width}%
              </button>
            ))}
          </div>
          <div className="ml-1 flex overflow-hidden rounded-md border border-border" aria-label="Image alignment">
            {([
              ["left", AlignLeft, "Align image left"],
              ["center", AlignCenter, "Center image"],
              ["right", AlignRight, "Align image right"],
            ] as const).map(([alignment, Icon, title]) => (
              <button
                key={alignment}
                type="button"
                title={title}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => editor.chain().focus().updateAttributes("image", { align: alignment }).run()}
                className={`flex h-7 w-8 items-center justify-center border-r border-border last:border-r-0 ${normalizeImageAlignment(editor.getAttributes("image").align) === alignment ? "bg-primary text-primary-foreground" : "bg-background text-muted-foreground hover:bg-muted"}`}
              >
                <Icon className="h-3.5 w-3.5" />
              </button>
            ))}
          </div>
          <button type="button" title="Edit image link and alt text" onMouseDown={(event) => event.preventDefault()} onClick={openImageEditor} className="ml-1 flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground">
            <Pencil className="h-3.5 w-3.5" />
          </button>
          <button type="button" title="Remove image" onMouseDown={(event) => event.preventDefault()} onClick={() => editor.chain().focus().deleteSelection().run()} className="flex h-7 w-7 items-center justify-center rounded-md text-destructive hover:bg-destructive/10">
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Link dialog */}
      <Dialog open={linkDialog} onOpenChange={setLinkDialog}>
        <DialogContent showCloseButton={false} className="w-[calc(100vw-2rem)] max-w-md gap-3 p-5">
          <div className="flex items-center justify-between gap-2">
            <DialogTitle className="flex items-center gap-2 text-base"><LinkIcon className="w-4 h-4 text-primary" /> Insert link</DialogTitle>
            <button
              type="button"
              onClick={() => setInternalPickerOpen(true)}
              className="text-xs px-2.5 py-1 rounded-full border border-primary/40 text-primary hover:bg-primary/5"
              title="Pick a college, course, exam, career, subject, board…"
            >🔍 Link from site</button>
          </div>
          <div>
            <label className="text-xs font-medium text-muted-foreground">URL</label>
            <input autoFocus value={linkUrl} onChange={e => setLinkUrl(e.target.value)} placeholder="https://example.com or /colleges/iit-delhi" className="w-full mt-1 px-3 py-2 rounded-lg border border-border bg-background text-sm" />
          </div>
          {editor.state.selection.empty && (
            <div>
              <label className="text-xs font-medium text-muted-foreground">Display text</label>
              <input value={linkText} onChange={e => setLinkText(e.target.value)} placeholder="Click here" className="w-full mt-1 px-3 py-2 rounded-lg border border-border bg-background text-sm" />
            </div>
          )}
          {allowLeadLinks && <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" checked={linkLeadCapture} onChange={(event) => setLinkLeadCapture(event.target.checked)} className="mt-1" />
            <span>Show a small lead form before opening this link<span className="mt-1 block text-xs text-muted-foreground">Collect name, mobile and email. Works with internal and external web links.</span></span>
          </label>}
          <div className="flex justify-end gap-2 pt-1">
            <button type="button" onClick={() => setLinkDialog(false)} className="px-3 py-1.5 rounded-lg text-sm hover:bg-muted">Cancel</button>
            <button type="button" onClick={applyLink} className="px-3 py-1.5 rounded-lg bg-primary text-primary-foreground text-sm">Insert</button>
          </div>
        </DialogContent>
      </Dialog>

      <InternalLinkPicker
        open={internalPickerOpen}
        onClose={() => setInternalPickerOpen(false)}
        onPick={(url, label) => {
          setLinkUrl(url);
          if (!linkText) setLinkText(label);
        }}
      />

      {/* Image dialog */}
      <Dialog open={imageDialog} onOpenChange={setImageDialog}>
        <DialogContent showCloseButton={false} className="max-h-[90dvh] w-[calc(100vw-2rem)] max-w-lg gap-4 overflow-y-auto p-5">
            <DialogTitle className="flex items-center gap-2 text-base"><ImageIcon className="w-4 h-4 text-primary" /> {editingImage ? "Edit image" : "Insert image"}</DialogTitle>
            <ImageUploadField value={imgUrl} onChange={setImgUrl} label="Image URL or upload" folder="editor" maxSizeMb={8} placeholder="Paste an image URL" />
            <div>
              <label className="text-xs font-medium text-muted-foreground">Alt text</label>
              <input value={imgAlt} onChange={e => setImgAlt(e.target.value)} placeholder="Description for SEO" className="w-full mt-1 px-3 py-2 rounded-lg border border-border bg-background text-sm" />
            </div>
            <div>
              <div className="mb-2 flex items-center justify-between gap-3 text-xs font-medium text-muted-foreground">
                <span>Width</span>
                <span>{imgWidth}%</span>
              </div>
              <input type="range" min="20" max="100" step="1" value={imgWidth} onChange={(event) => setImgWidth(normalizeImageWidth(event.target.value))} className="w-full accent-primary" />
              <div className="mt-2 grid grid-cols-4 overflow-hidden rounded-md border border-border">
                {[35, 60, 85, 100].map((width) => (
                  <button key={width} type="button" onClick={() => setImgWidth(width)} className={`h-8 border-r border-border text-xs font-semibold last:border-r-0 ${imgWidth === width ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`}>{width}%</button>
                ))}
              </div>
            </div>
            <div>
              <label className="mb-2 block text-xs font-medium text-muted-foreground">Alignment</label>
              <div className="grid grid-cols-3 overflow-hidden rounded-md border border-border">
                {([
                  ["left", AlignLeft, "Left"],
                  ["center", AlignCenter, "Center"],
                  ["right", AlignRight, "Right"],
                ] as const).map(([alignment, Icon, text]) => (
                  <button key={alignment} type="button" onClick={() => setImgAlign(alignment)} className={`flex h-9 items-center justify-center gap-1.5 border-r border-border text-xs font-semibold last:border-r-0 ${imgAlign === alignment ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`}>
                    <Icon className="h-3.5 w-3.5" /> {text}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={() => setImageDialog(false)} className="px-3 py-1.5 rounded-lg text-sm hover:bg-muted">Cancel</button>
              <button type="button" onClick={applyImage} disabled={!imgUrl} className="px-3 py-1.5 rounded-lg bg-primary text-primary-foreground text-sm disabled:opacity-40">{editingImage ? "Update" : "Insert"}</button>
            </div>
        </DialogContent>
      </Dialog>

      {/* Document viewer dialog */}
      <Dialog open={docDialog} onOpenChange={setDocDialog}>
        <DialogContent showCloseButton={false} className="max-h-[90dvh] w-[calc(100vw-2rem)] max-w-lg gap-3 overflow-y-auto p-5">
            <DialogTitle className="flex items-center gap-2 text-base"><FileText className="w-4 h-4 text-primary" /> Insert document viewer</DialogTitle>
            <p className="text-xs text-muted-foreground">Upload one PDF (up to 20 MB / 500 pages) or images of its pages. PDFs are validated and losslessly optimized before storage. Insert, then save the content to keep the document.</p>
            <div>
              <label className="text-xs font-medium text-muted-foreground">Title (optional)</label>
              <input value={docTitle} onChange={e => setDocTitle(e.target.value)} placeholder="e.g. CUET 2026 Biology Question Paper PDF" className="w-full mt-1 px-3 py-2 rounded-lg border border-border bg-background text-sm" />
            </div>
            <label className="block border-2 border-dashed border-border rounded-xl p-4 text-center cursor-pointer hover:border-primary/50 transition">
              <input type="file" aria-label="Upload document" accept="application/pdf,.pdf,image/png,image/jpeg,image/webp,image/gif,image/avif" multiple disabled={docUploading} className="hidden" onChange={e => { void handleDocUpload(e.target.files); e.target.value = ""; }} />
              <ImageIcon className="w-6 h-6 mx-auto mb-1 text-muted-foreground" />
              <p className="text-xs text-muted-foreground">{docUploading ? "Uploading and optimizing…" : "Click to upload a PDF or image pages"}</p>
            </label>
            {docPdf && <div className="flex items-center gap-2 rounded-lg border p-3 text-sm"><FileText className="h-4 w-4" /><span className="flex-1">PDF ready to insert</span><button type="button" aria-label="Remove selected PDF" onClick={() => setDocPdf("")}><Trash2 className="h-4 w-4" /></button></div>}
            {docImages.length > 0 && (
              <div className="grid grid-cols-3 gap-2">
                {docImages.map((u, i) => (
                  <div key={i} className="relative group border border-border rounded-lg overflow-hidden bg-muted">
                    <img src={u} alt={`Page ${i + 1}`} className="w-full h-24 object-cover" />
                    <span className="absolute top-1 left-1 bg-foreground/80 text-background text-[10px] px-1.5 py-0.5 rounded">{i + 1}</span>
                    <button type="button" onClick={() => setDocImages(prev => prev.filter((_, idx) => idx !== i))}
                      className="absolute top-1 right-1 p-1 bg-destructive text-destructive-foreground rounded opacity-0 group-hover:opacity-100 transition">
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={() => setDocDialog(false)} className="px-3 py-1.5 rounded-lg text-sm hover:bg-muted">Cancel</button>
              <button type="button" onClick={applyDoc} disabled={docUploading || (!docImages.length && !docPdf)} className="px-3 py-1.5 rounded-lg bg-primary text-primary-foreground text-sm disabled:opacity-40">{docPdf ? "Insert PDF" : `Insert (${docImages.length})`}</button>
            </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

const TEXT_COLORS = ["#000000", "#ef4444", "#f97316", "#eab308", "#22c55e", "#3b82f6", "#8b5cf6", "#ec4899"];
const HIGHLIGHT_COLORS = ["#fef08a", "#bbf7d0", "#bfdbfe", "#fecaca", "#e9d5ff", "#fed7aa"];

function ColorPicker({ editor }: { editor: Editor }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <button type="button" onClick={() => setOpen(o => !o)} title="Text color" className="p-1.5 rounded text-muted-foreground hover:bg-muted hover:text-foreground flex items-center">
        <Palette className="w-3.5 h-3.5" /><ChevronDown className="w-3 h-3" />
      </button>
      {open && (
        <div className="absolute left-0 top-full mt-1 z-50 bg-card border border-border rounded-lg shadow-lg p-2 grid grid-cols-4 gap-1 w-32">
          {TEXT_COLORS.map(c => (
            <button key={c} type="button" onClick={() => { editor.chain().focus().setColor(c).run(); setOpen(false); }} className="w-6 h-6 rounded border border-border" style={{ backgroundColor: c }} title={c} />
          ))}
          <button type="button" onClick={() => { editor.chain().focus().unsetColor().run(); setOpen(false); }} className="col-span-4 text-[10px] px-2 py-1 hover:bg-muted rounded">Clear</button>
        </div>
      )}
    </div>
  );
}

function HighlightPicker({ editor }: { editor: Editor }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <button type="button" onClick={() => setOpen(o => !o)} title="Highlight" className="p-1.5 rounded text-muted-foreground hover:bg-muted hover:text-foreground flex items-center">
        <Highlighter className="w-3.5 h-3.5" /><ChevronDown className="w-3 h-3" />
      </button>
      {open && (
        <div className="absolute left-0 top-full mt-1 z-50 bg-card border border-border rounded-lg shadow-lg p-2 grid grid-cols-3 gap-1 w-28">
          {HIGHLIGHT_COLORS.map(c => (
            <button key={c} type="button" onClick={() => { editor.chain().focus().toggleHighlight({ color: c }).run(); setOpen(false); }} className="w-6 h-6 rounded border border-border" style={{ backgroundColor: c }} title={c} />
          ))}
          <button type="button" onClick={() => { editor.chain().focus().unsetHighlight().run(); setOpen(false); }} className="col-span-3 text-[10px] px-2 py-1 hover:bg-muted rounded">Clear</button>
        </div>
      )}
    </div>
  );
}
