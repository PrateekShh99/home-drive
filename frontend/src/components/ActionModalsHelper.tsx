import type { DriveInfo, EntryInfo } from '../lib/types';
import { AuthModal, ConfirmDeleteModal, TextPromptModal, TransferModal } from './ActionModals';

export function ActionModalsPlaceholder({
  mkdirOpen,
  onCloseMkdir,
  onCreateFolder,
  renameTarget,
  onCloseRename,
  onRename,
  deleteTargets,
  onCloseDelete,
  onDelete,
  transfer,
  drives,
  onCloseTransfer,
  onTransfer,
  authNeeded,
  onUnlock,
}: {
  mkdirOpen: boolean;
  onCloseMkdir: () => void;
  onCreateFolder: (name: string) => Promise<void>;
  renameTarget: EntryInfo | null;
  onCloseRename: () => void;
  onRename: (target: EntryInfo, newName: string) => Promise<void>;
  deleteTargets: string[];
  onCloseDelete: () => void;
  onDelete: () => Promise<void>;
  transfer: { mode: 'move' | 'copy' | null; sources: string[] };
  drives: DriveInfo[];
  onCloseTransfer: () => void;
  onTransfer: (destination: string) => Promise<void>;
  authNeeded: boolean;
  onUnlock: (token: string) => void;
}) {
  return (
    <>
      <TextPromptModal
        open={mkdirOpen}
        title="New Folder"
        label="Folder name"
        initialValue=""
        submitLabel="Create"
        onClose={onCloseMkdir}
        onSubmit={onCreateFolder}
      />
      <TextPromptModal
        open={renameTarget !== null}
        title="Rename Item"
        label="New name"
        initialValue={renameTarget?.name ?? ''}
        submitLabel="Rename"
        onClose={onCloseRename}
        onSubmit={(name) => (renameTarget ? onRename(renameTarget, name) : Promise.resolve())}
      />
      <ConfirmDeleteModal paths={deleteTargets} onClose={onCloseDelete} onConfirm={onDelete} />
      <TransferModal
        mode={transfer.mode}
        drives={drives}
        sources={transfer.sources}
        onClose={onCloseTransfer}
        onConfirm={onTransfer}
      />
      <AuthModal open={authNeeded} onSubmit={onUnlock} />
    </>
  );
}
