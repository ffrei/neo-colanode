import { type NodeViewProps } from '@tiptap/core';
import { NodeViewWrapper } from '@tiptap/react';

import { FileBlock } from '@colanode/ui/components/files/file-block';

export const FileNodeView = ({ node, editor }: NodeViewProps) => {
  const id = node.attrs.id;
  if (!id) {
    return null;
  }

  // Every file of the document, in order: the image viewer navigates between them.
  const getGalleryIds = () => {
    const ids: string[] = [];
    editor.state.doc.descendants((child) => {
      if (child.type.name === node.type.name && child.attrs.id) {
        ids.push(child.attrs.id);
      }
    });
    return ids;
  };

  return (
    <NodeViewWrapper>
      <FileBlock id={id} getGalleryIds={getGalleryIds} />
    </NodeViewWrapper>
  );
};
