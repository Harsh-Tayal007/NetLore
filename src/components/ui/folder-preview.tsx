// Adapted from React Bits Folder. See docs/licenses/react-bits-folder-LICENSE.md.
export function FolderPreview({ titles }: { titles: readonly string[] }) {
  return <span className="folder-preview" aria-hidden="true">
    <span className="folder-preview-back">
      {titles.slice(0, 3).map((title, index) => <span key={index} className="folder-preview-paper" title={title}>{title}</span>)}
      <span className="folder-preview-front" />
      <span className="folder-preview-front folder-preview-front--right" />
    </span>
  </span>;
}
