import Link from "@tiptap/extension-link";

export const LeadCaptureLink = Link.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      leadCapture: {
        default: false,
        parseHTML: (element) => element.getAttribute("data-lead-capture") === "true",
        renderHTML: (attributes) => attributes.leadCapture ? { "data-lead-capture": "true" } : {},
      },
      skipLeadGate: {
        default: false,
        parseHTML: (element) => element.hasAttribute("data-no-lead-gate"),
        renderHTML: (attributes) => attributes.skipLeadGate ? { "data-no-lead-gate": "true" } : {},
      },
    };
  },
});
