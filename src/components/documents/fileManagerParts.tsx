import React, { useState } from 'react';
import { Document } from '../../types';
import {
    DocumentIcon, LargeFolderIcon, EditIcon, TrashIcon, DownloadIcon, EyeIcon, ShareIcon,
    ChevronRightIcon, ArrowsExpandIcon, LinkIcon, UserUploadIcon,
    SparklesIcon, ImageIcon, ChartBarIcon, UserCircleIcon,
} from '../../constants';
import Tooltip from '../Tooltip';
import { Button, Input } from '../ui';
import { formatBytes, formatDateSafe, fileExtensionSafe } from '../../utils/formatting';
import { FolderNode } from '../../utils/documentFolderTree';
import { Z_CLASS } from '../../overlays/constants';

// ─────────────────────────────────────────────────────────────────────────────
// fileManagerParts.tsx — presentational building blocks of the Drive-style
// Documents file manager (Round 39 build; Round 40 legibility pass 2026-12-01:
// flat matter folders, spacious row-card default view, wide grid cards,
// single-line action labels). Everything here is pure UI: callbacks in,
// pixels out. All tree/data logic lives in documentFolderTree.ts +
// DocumentsFileManager.tsx.
// ─────────────────────────────────────────────────────────────────────────────

// Light-mode aesthetic per the owner's craft spec: white cards, hairline
// borders, slate-900 titles, slate-500 metadata. Dark classes preserved.
const CARD = 'bg-white dark:bg-zinc-800/60 border border-slate-200 dark:border-zinc-700 rounded-lg hover:border-primary-400/70 hover:shadow-sm transition-all';
// Round 40: WIDE cards only — cramped 3–5 column tiles truncated titles to
// 3–4 characters. One column on phones, 2 in small panels, 3–4 max on XL.
const GRID_COLS = 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2 sm:gap-3';
const KEBAB = 'p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:text-slate-200 dark:hover:bg-zinc-700 transition-colors flex-shrink-0';
// Every action label stays on ONE line — never stacks into a narrow column.
const ACTION_NOWRAP = 'whitespace-nowrap';

export const getFileIcon = (fileName: string, mimeType?: string) => {
    const extension = fileExtensionSafe(fileName, '');
    if (extension === 'pdf' || mimeType === 'application/pdf') {
        return <div className="p-2 bg-red-100 dark:bg-red-900/30 rounded-lg text-red-600 dark:text-red-400 font-bold text-2xs flex items-center justify-center w-9 h-9">PDF</div>;
    }
    if (['jpg', 'jpeg', 'png', 'gif', 'webp'].includes(extension) || mimeType?.startsWith('image/')) {
        return <div className="p-2 bg-purple-100 dark:bg-purple-900/30 rounded-lg text-purple-600 dark:text-purple-400 flex items-center justify-center w-9 h-9"><ImageIcon className="w-5 h-5" /></div>;
    }
    if (['xls', 'xlsx', 'csv'].includes(extension) || mimeType?.includes('sheet') || mimeType?.includes('excel')) {
        return <div className="p-2 bg-green-100 dark:bg-green-900/30 rounded-lg text-green-600 dark:text-green-400 flex items-center justify-center w-9 h-9"><ChartBarIcon className="w-5 h-5" /></div>;
    }
    if (['doc', 'docx'].includes(extension) || mimeType?.includes('word')) {
        return <div className="p-2 bg-blue-100 dark:bg-blue-900/30 rounded-lg text-blue-600 dark:text-blue-400 font-bold text-2xs flex items-center justify-center w-9 h-9">DOC</div>;
    }
    return <div className="p-2 bg-slate-100 dark:bg-zinc-700 rounded-lg text-slate-500 dark:text-zinc-400 flex items-center justify-center w-9 h-9"><DocumentIcon className="w-5 h-5" /></div>;
};

const FOLDER_ICON_COLORS: Record<string, string> = {
    matter: 'text-amber-500',
    general: 'text-slate-400',
    custom: 'text-sky-500',
};

/** Status badge: court processes carry their litigation lifecycle (DRAFT /
 *  FILED / SERVED / CONFIRMED); other files show a soft category chip. */
export const DocStatusBadge: React.FC<{ doc: Document; categoryName?: string }> = ({ doc, categoryName }) => {
    if (doc.isCourtProcess && doc.litigationStatus) {
        const map: Record<string, string> = {
            draft: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-zinc-700 dark:text-zinc-300 dark:border-zinc-600',
            filed: 'bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-900/30 dark:text-orange-300 dark:border-orange-800',
            served: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-900/30 dark:text-blue-300 dark:border-blue-800',
            acknowledged: 'bg-green-50 text-green-700 border-green-200 dark:bg-green-900/30 dark:text-green-300 dark:border-green-800',
        };
        const labels: Record<string, string> = { draft: 'DRAFT', filed: 'FILED', served: 'SERVED', acknowledged: 'CONFIRMED' };
        return (
            <span className={`inline-flex items-center px-1.5 py-0.5 rounded-full text-3xs font-black uppercase tracking-tight border ${map[doc.litigationStatus] || map.draft}`}>
                {labels[doc.litigationStatus] || doc.litigationStatus.toUpperCase()}
            </span>
        );
    }
    if (doc.signedAt) {
        return <span className="inline-flex items-center px-1.5 py-0.5 rounded-full text-3xs font-black uppercase tracking-tight border bg-green-50 text-green-700 border-green-200 dark:bg-green-900/30 dark:text-green-300 dark:border-green-800">SIGNED</span>;
    }
    if (categoryName) {
        return (
            <span className="inline-flex max-w-full truncate px-1.5 py-0.5 rounded-full text-3xs font-bold uppercase tracking-tight border bg-slate-50 text-slate-600 border-slate-200 dark:bg-zinc-700 dark:text-zinc-300 dark:border-zinc-600">
                {categoryName}
            </span>
        );
    }
    return null;
};

const SectionLabel: React.FC<{ label: string; count?: number; hint?: string }> = ({ label, count, hint }) => (
    <div className="flex items-baseline gap-2 px-1 mb-2">
        <h4 className="text-2xs font-black uppercase tracking-widest text-slate-400 dark:text-zinc-500">{label}</h4>
        {typeof count === 'number' && <span className="text-2xs font-bold text-slate-300 dark:text-zinc-600">{count}</span>}
        {hint && <span className="text-2xs text-slate-300 dark:text-zinc-600 truncate">{hint}</span>}
    </div>
);

// ─── Folder card ────────────────────────────────────────────────────────────

interface FolderCardProps {
    node: FolderNode;
    isDropTarget: boolean;
    onOpen: () => void;
    onMenu: () => void;
    onDropOnFolder: () => void;
}

const FolderCard: React.FC<FolderCardProps> = ({ node, isDropTarget, onOpen, onMenu, onDropOnFolder }) => {
    const iconColor = FOLDER_ICON_COLORS[node.kind] || 'text-slate-400';
    return (
        <div
            role="button"
            tabIndex={0}
            onClick={onOpen}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') onOpen(); }}
            onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; }}
            onDrop={(e) => { e.preventDefault(); onDropOnFolder(); }}
            title={node.label}
            className={`${CARD} p-3 flex flex-col gap-2 cursor-pointer ${isDropTarget ? 'ring-2 ring-primary-400 border-primary-400' : ''}`}
        >
            <div className="flex items-start justify-between gap-1">
                <LargeFolderIcon className={`w-7 h-7 ${iconColor} flex-shrink-0`} />
                <Button variant="bare"  onClick={(e) => { e.stopPropagation(); onMenu(); }} className={KEBAB} aria-label="Folder options">
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M12 6h.01M12 12h.01M12 18h.01" />
                    </svg>
                </Button>
            </div>
            <Tooltip text={node.label}>
                {/* Round 40: clean line-clamp-2 title on WIDE cards — full
                    label legible; no inner truncate spans eating party names. */}
                <p className="text-sm font-bold text-slate-900 dark:text-white leading-snug line-clamp-2 break-words">
                    {node.label}
                </p>
            </Tooltip>
            <div className="mt-auto flex flex-wrap items-center gap-1.5 text-3xs text-slate-500 dark:text-zinc-400">
                {node.suitNumber && (
                    <Tooltip text={node.suitNumber}>
                        <span className={`${ACTION_NOWRAP} px-1.5 py-0.5 rounded bg-slate-100 dark:bg-zinc-700 border border-slate-200 dark:border-zinc-600 font-bold max-w-[140px] truncate`}>
                            {node.suitNumber}
                        </span>
                    </Tooltip>
                )}
                <span className="font-bold">{node.totalDocs} item{node.totalDocs !== 1 ? 's' : ''}</span>
                {node.lastModified && <span className="truncate">· {formatDateSafe(node.lastModified)}</span>}
            </div>
        </div>
    );
};

// ─── Document card (grid) ───────────────────────────────────────────────────

interface DocCardProps {
    doc: Document;
    selected: boolean;
    isTouch: boolean;
    categoryName?: string;
    showAssign?: boolean;
    onSelect: () => void;
    onOpen: () => void;
    onMenu: () => void;
    onAssignToMatter?: () => void;
    onDragStart?: () => void;
    onDragEnd?: () => void;
    matterHint?: string;
}

const DocCard: React.FC<DocCardProps> = ({ doc, selected, isTouch, categoryName, showAssign, onSelect, onOpen, onMenu, onAssignToMatter, onDragStart, onDragEnd, matterHint }) => {
    const fileName = doc.file?.name || doc.title;
    return (
        <div
            draggable={!isTouch && !!onDragStart}
            onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; onDragStart?.(); }}
            onDragEnd={onDragEnd}
            onClick={() => (isTouch ? onOpen() : onSelect())}
            onDoubleClick={onOpen}
            title={doc.title}
            className={`${CARD} p-3 flex flex-col gap-2 cursor-pointer ${selected ? 'ring-2 ring-primary-400 border-primary-400' : ''}`}
        >
            <div className="flex items-start justify-between gap-1">
                {getFileIcon(fileName, doc.file?.type)}
                <Button variant="bare"  onClick={(e) => { e.stopPropagation(); onMenu(); }} className={KEBAB} aria-label="More options">
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M12 6h.01M12 12h.01M12 18h.01" />
                    </svg>
                </Button>
            </div>
            <Tooltip text={doc.title}>
                <p className="text-sm font-semibold text-slate-900 dark:text-white leading-snug line-clamp-2 break-words min-h-[2rem]">{doc.title}</p>
            </Tooltip>
            <div className="mt-auto flex flex-wrap items-center gap-1.5 text-3xs text-slate-500 dark:text-zinc-400">
                <DocStatusBadge doc={doc} categoryName={categoryName} />
                <span className="truncate">{matterHint || formatDateSafe(doc.dateFiled)}</span>
                {doc.file && <span className="flex-shrink-0">· {formatBytes(doc.file.size)}</span>}
            </div>
            {showAssign && onAssignToMatter && (
                <Button variant="bare" 
                    onClick={(e) => { e.stopPropagation(); onAssignToMatter(); }}
                    className={`${ACTION_NOWRAP} self-start mt-1 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-primary-50 dark:bg-primary-900/30 text-primary-700 dark:text-primary-300 border border-primary-200 dark:border-primary-800 text-2xs font-bold hover:bg-primary-100 transition-colors`}
                    title="Assign to Matter"
                >
                    <LinkIcon className="w-3.5 h-3.5" /> Assign Matter
                </Button>
            )}
        </div>
    );
};

// ─── Grid content (folders + files) ─────────────────────────────────────────

export interface FolderGridContentProps {
    current: FolderNode;
    visibleFolders: FolderNode[];
    docFiles: Document[];
    selectedDocId: string | null;
    isTouch: boolean;
    dragDocId: string | null;
    dropTargetId: string | null;
    categoryName: (id?: string) => string | undefined;
    matterLabel: string;
    onOpenFolder: (node: FolderNode) => void;
    onSelect: (doc: Document) => void;
    onOpen: (doc: Document) => void;
    onMenu: (doc: Document) => void;
    onFolderMenu: (node: FolderNode) => void;
    onDragStart: (docId: string) => void;
    onDropOnFolder: (docId: string, node: FolderNode) => void;
    setDropTargetId: (id: string | null) => void;
    onAssignToMatter: (doc: Document) => void;
}

export const FolderGridContent: React.FC<FolderGridContentProps> = ({
    current, visibleFolders, docFiles, selectedDocId, isTouch, dragDocId, dropTargetId,
    categoryName, matterLabel, onOpenFolder, onSelect, onOpen, onMenu, onFolderMenu,
    onDragStart, onDropOnFolder, setDropTargetId, onAssignToMatter,
}) => {
    const [dragOverFolder, setDragOverFolder] = useState<string | null>(null);
    const showAssign = current.kind === 'general' || current.kind === 'root';
    return (
        <div className="pb-24">
            {visibleFolders.length > 0 && (
                <div className="mb-5">
                    <SectionLabel
                        label={current.kind === 'root' ? 'Folders' : 'Subfolders'}
                        count={visibleFolders.length}
                        hint={current.kind === 'root' ? `auto-organized by ${matterLabel.toLowerCase()}` : undefined}
                    />
                    <div className={GRID_COLS}>
                        {visibleFolders.map(node => (
                            <FolderCard
                                key={node.id}
                                node={node}
                                isDropTarget={(dropTargetId || dragOverFolder) === node.id && !!dragDocId}
                                onOpen={() => onOpenFolder(node)}
                                onMenu={() => onFolderMenu(node)}
                                onDropOnFolder={() => { setDragOverFolder(null); if (dragDocId) onDropOnFolder(dragDocId, node); }}
                            />
                        ))}
                    </div>
                </div>
            )}
            {docFiles.length > 0 ? (
                <div>
                    <SectionLabel label="Files" count={docFiles.length} />
                    <div className={GRID_COLS}>
                        {docFiles.map(doc => (
                            <DocCard
                                key={doc.id}
                                doc={doc}
                                selected={selectedDocId === doc.id}
                                isTouch={isTouch}
                                categoryName={categoryName(doc.categoryId)}
                                showAssign={showAssign && !doc.matterId && !doc.matter}
                                onSelect={() => onSelect(doc)}
                                onOpen={() => onOpen(doc)}
                                onMenu={() => onMenu(doc)}
                                onAssignToMatter={() => onAssignToMatter(doc)}
                                onDragStart={() => onDragStart(doc.id)}
                                onDragEnd={() => { setDragOverFolder(null); setDropTargetId(null); }}
                            />
                        ))}
                    </div>
                </div>
            ) : visibleFolders.length === 0 ? (
                <div className="py-16 flex flex-col items-center text-center">
                    <LargeFolderIcon className="w-12 h-12 text-slate-200 dark:text-zinc-700 mb-3" />
                    <p className="text-sm font-bold text-slate-500">This folder is empty</p>
                    <p className="text-xs text-slate-400 mt-1">Upload a file or create a document with + New.</p>
                </div>
            ) : null}
            {dragDocId && (
                <p className="fixed bottom-2 left-1/2 -translate-x-1/2 px-3 py-1.5 rounded-full bg-slate-900/85 text-white text-xs font-bold pointer-events-none">
                    Drag onto a folder to move the file
                </p>
            )}
        </div>
    );
};

// ─── Row cards (the DEFAULT presentation, Round 40) ───────────────────────
// Spacious, scannable horizontal rows: clear primary line (title, clean
// line-clamp-2, never mid-word broken), clean secondary metadata line, and
// single-line actions. Replaces the cramped compact table.

interface FolderRowProps {
    node: FolderNode;
    isDropTarget: boolean;
    onOpen: () => void;
    onMenu: () => void;
    onDropOnFolder: () => void;
}

const FolderRow: React.FC<FolderRowProps> = ({ node, isDropTarget, onOpen, onMenu, onDropOnFolder }) => {
    const iconColor = FOLDER_ICON_COLORS[node.kind] || 'text-slate-400';
    return (
        <div
            role="button"
            tabIndex={0}
            onClick={onOpen}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') onOpen(); }}
            onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; }}
            onDrop={(e) => { e.preventDefault(); onDropOnFolder(); }}
            title={node.label}
            className={`${CARD} flex items-center gap-3 px-3 sm:px-4 py-3 cursor-pointer ${isDropTarget ? 'ring-2 ring-primary-400 border-primary-400' : ''}`}
        >
            <LargeFolderIcon className={`w-6 h-6 ${iconColor} flex-shrink-0`} />
            <div className="flex-1 min-w-0">
                <p className="text-sm font-bold text-slate-900 dark:text-white leading-snug line-clamp-2 break-words">{node.label}</p>
                <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-zinc-400">
                    {node.suitNumber && (
                        <Tooltip text={node.suitNumber}>
                            <span className={`${ACTION_NOWRAP} px-1.5 py-0.5 rounded bg-slate-100 dark:bg-zinc-700 border border-slate-200 dark:border-zinc-600 font-bold max-w-[160px] truncate`}>
                                {node.suitNumber}
                            </span>
                        </Tooltip>
                    )}
                    <span className="font-bold">{node.totalDocs} item{node.totalDocs !== 1 ? 's' : ''}</span>
                    {node.lastModified && <span className="truncate">· modified {formatDateSafe(node.lastModified)}</span>}
                </div>
            </div>
            <Button variant="bare"  onClick={(e) => { e.stopPropagation(); onMenu(); }} className={KEBAB} aria-label="Folder options">
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 6h.01M12 12h.01M12 18h.01" />
                </svg>
            </Button>
        </div>
    );
};

interface DocRowProps {
    doc: Document;
    selected: boolean;
    isTouch: boolean;
    categoryName?: string;
    showAssign?: boolean;
    onSelect: () => void;
    onOpen: () => void;
    onMenu: () => void;
    onAssignToMatter?: () => void;
    onDragStart?: () => void;
    onDragEnd?: () => void;
    matterHint?: string;
}

export const DocRow: React.FC<DocRowProps> = ({ doc, selected, isTouch, categoryName, showAssign, onSelect, onOpen, onMenu, onAssignToMatter, onDragStart, onDragEnd, matterHint }) => {
    const fileName = doc.file?.name || doc.title;
    return (
        <div
            draggable={!isTouch && !!onDragStart}
            onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; onDragStart?.(); }}
            onDragEnd={onDragEnd}
            onClick={() => (isTouch ? onOpen() : onSelect())}
            onDoubleClick={onOpen}
            title={doc.title}
            className={`${CARD} flex items-center gap-3 px-3 sm:px-4 py-3 cursor-pointer ${selected ? 'ring-2 ring-primary-400 border-primary-400' : ''}`}
        >
            {getFileIcon(fileName, doc.file?.type)}
            <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-slate-900 dark:text-white leading-snug line-clamp-2 break-words">{doc.title}</p>
                <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-zinc-400">
                    <DocStatusBadge doc={doc} categoryName={categoryName} />
                    {matterHint && <span className="truncate">{matterHint}</span>}
                    {doc.analysisState === 'complete' && <SparklesIcon className="w-3 h-3 text-purple-500 flex-shrink-0" />}
                    <span className="whitespace-nowrap">{formatDateSafe(doc.dateFiled)}</span>
                    {doc.file && <span className="flex-shrink-0 whitespace-nowrap">· {formatBytes(doc.file.size)}</span>}
                </div>
            </div>
            {showAssign && onAssignToMatter && (
                <Button variant="bare" 
                    onClick={(e) => { e.stopPropagation(); onAssignToMatter(); }}
                    className={`${ACTION_NOWRAP} flex-shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-primary-50 dark:bg-primary-900/30 text-primary-700 dark:text-primary-300 border border-primary-200 dark:border-primary-800 text-2xs font-bold hover:bg-primary-100 transition-colors`}
                    title="Assign to Matter"
                >
                    <LinkIcon className="w-3.5 h-3.5" /> Assign Matter
                </Button>
            )}
            <Button variant="bare"  onClick={(e) => { e.stopPropagation(); onMenu(); }} className={KEBAB} aria-label="More options">
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 6h.01M12 12h.01M12 18h.01" />
                </svg>
            </Button>
        </div>
    );
};

export interface FolderRowsContentProps {
    current: FolderNode;
    visibleFolders: FolderNode[];
    docFiles: Document[];
    selectedDocId: string | null;
    isTouch: boolean;
    dragDocId: string | null;
    dropTargetId: string | null;
    categoryName: (id?: string) => string | undefined;
    matterLabel: string;
    onOpenFolder: (node: FolderNode) => void;
    onSelect: (doc: Document) => void;
    onOpen: (doc: Document) => void;
    onMenu: (doc: Document) => void;
    onFolderMenu: (node: FolderNode) => void;
    onDragStart: (docId: string) => void;
    onDropOnFolder: (docId: string, node: FolderNode) => void;
    setDropTargetId: (id: string | null) => void;
    onAssignToMatter: (doc: Document) => void;
}

export const FolderRowsContent: React.FC<FolderRowsContentProps> = ({
    current, visibleFolders, docFiles, selectedDocId, isTouch, dragDocId, dropTargetId,
    categoryName, matterLabel, onOpenFolder, onSelect, onOpen, onMenu, onFolderMenu,
    onDragStart, onDropOnFolder, setDropTargetId, onAssignToMatter,
}) => {
    const [dragOverFolder, setDragOverFolder] = useState<string | null>(null);
    const showAssign = current.kind === 'general' || current.kind === 'root';
    return (
        <div className="pb-24">
            {visibleFolders.length > 0 && (
                <div className="mb-5">
                    <SectionLabel
                        label={current.kind === 'root' ? 'Folders' : 'Subfolders'}
                        count={visibleFolders.length}
                        hint={current.kind === 'root' ? `auto-organized by ${matterLabel.toLowerCase()}` : undefined}
                    />
                    <div className="space-y-2">
                        {visibleFolders.map(node => (
                            <FolderRow
                                key={node.id}
                                node={node}
                                isDropTarget={(dropTargetId || dragOverFolder) === node.id && !!dragDocId}
                                onOpen={() => onOpenFolder(node)}
                                onMenu={() => onFolderMenu(node)}
                                onDropOnFolder={() => { setDragOverFolder(null); if (dragDocId) onDropOnFolder(dragDocId, node); }}
                            />
                        ))}
                    </div>
                </div>
            )}
            {docFiles.length > 0 ? (
                <div>
                    <SectionLabel label="Files" count={docFiles.length} />
                    <div className="space-y-2">
                        {docFiles.map(doc => (
                            <DocRow
                                key={doc.id}
                                doc={doc}
                                selected={selectedDocId === doc.id}
                                isTouch={isTouch}
                                categoryName={categoryName(doc.categoryId)}
                                showAssign={showAssign && !doc.matterId && !doc.matter}
                                onSelect={() => onSelect(doc)}
                                onOpen={() => onOpen(doc)}
                                onMenu={() => onMenu(doc)}
                                onAssignToMatter={() => onAssignToMatter(doc)}
                                onDragStart={() => onDragStart(doc.id)}
                                onDragEnd={() => { setDragOverFolder(null); setDropTargetId(null); }}
                            />
                        ))}
                    </div>
                </div>
            ) : visibleFolders.length === 0 ? (
                <div className="py-16 flex flex-col items-center text-center">
                    <LargeFolderIcon className="w-12 h-12 text-slate-200 dark:text-zinc-700 mb-3" />
                    <p className="text-sm font-bold text-slate-500">This folder is empty</p>
                    <p className="text-xs text-slate-400 mt-1">Upload a file or create a document with + New.</p>
                </div>
            ) : null}
            {dragDocId && (
                <p className="fixed bottom-2 left-1/2 -translate-x-1/2 px-3 py-1.5 rounded-full bg-slate-900/85 text-white text-xs font-bold pointer-events-none">
                    Drag onto a folder to move the file
                </p>
            )}
        </div>
    );
};

// ─── Search results ─────────────────────────────────────────────────────────

export interface SearchResultsProps {
    hits: { doc: Document; field: string }[];
    folderHits: FolderNode[];
    docs: Document[];
    view: 'grid' | 'rows';
    selectedDocId: string | null;
    isTouch: boolean;
    categoryName: (id?: string) => string | undefined;
    onOpenFolder: (node: FolderNode) => void;
    onSelect: (doc: Document) => void;
    onOpen: (doc: Document) => void;
    onMenu: (doc: Document) => void;
}

export const SearchResults: React.FC<SearchResultsProps> = ({ hits, folderHits, docs, view, selectedDocId, isTouch, categoryName, onOpenFolder, onSelect, onOpen, onMenu }) => {
    const fieldLabel: Record<string, string> = {
        title: 'title match', matter: 'matter match', suit: 'suit number match',
        category: 'category match', folder: 'folder match',
    };
    return (
        <div className="pb-24 space-y-5">
            {folderHits.length > 0 && (
                <div>
                    <SectionLabel label="Matching Folders" count={folderHits.length} />
                    <div className="space-y-2">
                        {folderHits.map(node => (
                            <Button variant="bare"  key={node.id} onClick={() => onOpenFolder(node)}
                                className={`w-full flex items-center gap-3 p-3 sm:px-4 ${CARD} text-left`}>
                                <LargeFolderIcon className={`w-5 h-5 ${FOLDER_ICON_COLORS[node.kind] || 'text-slate-400'} flex-shrink-0`} />
                                <div className="min-w-0 flex-1">
                                    <p className="text-sm font-bold text-slate-900 dark:text-white leading-snug line-clamp-2 break-words">{node.label}</p>
                                    <p className="text-xs text-slate-500 dark:text-zinc-400 truncate">
                                        {node.suitNumber ? `${node.suitNumber} · ` : ''}{node.totalDocs} item{node.totalDocs !== 1 ? 's' : ''}
                                    </p>
                                </div>
                                <ChevronRightIcon className="w-4 h-4 text-slate-300 flex-shrink-0" />
                            </Button>
                        ))}
                    </div>
                </div>
            )}
            <div>
                <SectionLabel label="Matching Files" count={hits.length} />
                {hits.length === 0 && docs.length === 0 && folderHits.length === 0 ? (
                    <div className="py-12 flex flex-col items-center text-center">
                        <DocumentIcon className="w-10 h-10 text-slate-200 dark:text-zinc-700 mb-3" />
                        <p className="text-sm font-bold text-slate-500">No matches</p>
                        <p className="text-xs text-slate-400 mt-1">Try another term — titles, party names, suit numbers and categories are searched.</p>
                    </div>
                ) : view === 'grid' ? (
                    <div className={GRID_COLS}>
                        {hits.map(h => (
                            <DocCard
                                key={h.doc.id}
                                doc={h.doc}
                                selected={selectedDocId === h.doc.id}
                                isTouch={isTouch}
                                categoryName={categoryName(h.doc.categoryId)}
                                onSelect={() => onSelect(h.doc)}
                                onOpen={() => onOpen(h.doc)}
                                onMenu={() => onMenu(h.doc)}
                                matterHint={fieldLabel[h.field]}
                            />
                        ))}
                    </div>
                ) : (
                    <div className="space-y-2">
                        {hits.map(h => (
                            <DocRow
                                key={h.doc.id}
                                doc={h.doc}
                                selected={selectedDocId === h.doc.id}
                                isTouch={isTouch}
                                categoryName={categoryName(h.doc.categoryId)}
                                onSelect={() => onSelect(h.doc)}
                                onOpen={() => onOpen(h.doc)}
                                onMenu={() => onMenu(h.doc)}
                                matterHint={fieldLabel[h.field]}
                            />
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
};

// ─── Bottom-sheet menus ─────────────────────────────────────────────────────

const SheetShell: React.FC<{ children: React.ReactNode; onClose: () => void }> = ({ children, onClose }) => (
    <div className={`fixed inset-0 ${Z_CLASS.sidePanel} flex items-end sm:items-center justify-center animate-in fade-in duration-200`}>
        <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={onClose} />
        <div className="relative z-10 w-full sm:max-w-sm bg-white dark:bg-zinc-900 rounded-t-3xl sm:rounded-2xl shadow-2xl border-t sm:border border-slate-200 dark:border-zinc-700 max-h-[80vh] overflow-y-auto animate-in slide-in-from-bottom sm:zoom-in-95 duration-300">
            <div className="flex justify-center pt-3 pb-1 sm:hidden">
                <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-zinc-600" />
            </div>
            {children}
        </div>
    </div>
);

const SheetAction: React.FC<{ icon: React.ReactNode; iconBg: string; label: string; sub?: string; danger?: boolean; onClick: () => void }> = ({ icon, iconBg, label, sub, danger, onClick }) => (
    <Button variant="bare"  onClick={onClick} className={`w-full flex items-center gap-3 px-5 py-3 transition-colors ${danger ? 'hover:bg-red-50 dark:hover:bg-red-900/20' : 'hover:bg-slate-50 dark:hover:bg-zinc-800'}`}>
        <div className={`w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0 ${iconBg}`}>{icon}</div>
        <div className="text-left min-w-0">
            <span className={`block text-sm font-semibold truncate ${danger ? 'text-red-600 dark:text-red-400' : 'text-slate-700 dark:text-zinc-200'}`}>{label}</span>
            {sub && <span className="block text-3xs text-slate-400 truncate">{sub}</span>}
        </div>
    </Button>
);

export interface DocMenuSheetProps {
    doc: Document;
    unassigned: boolean;
    onClose: () => void;
    onOpen: () => void;
    onViewDetails: () => void;
    onEdit: () => void;
    onRename: () => void;
    onMove: () => void;
    onLinkToMatter: () => void;
    onDownload: () => void;
    onDelete: () => void;
}

export const DocMenuSheet: React.FC<DocMenuSheetProps> = ({ doc, unassigned, onClose, onOpen, onViewDetails, onEdit, onRename, onMove, onLinkToMatter, onDownload, onDelete }) => (
    <SheetShell onClose={onClose}>
        <div className="px-5 py-3 border-b border-slate-100 dark:border-zinc-800">
            <p className="text-sm font-bold text-slate-900 dark:text-white truncate">{doc.title}</p>
            <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                {formatDateSafe(doc.dateFiled, 'en-GB', '—', { day: 'numeric', month: 'long', year: 'numeric' })}
                {doc.file && <span> · {formatBytes(doc.file.size)}</span>}
            </p>
        </div>
        <div className="py-2">
            <SheetAction onClick={onOpen} iconBg="bg-green-100 dark:bg-green-900/30" icon={<ArrowsExpandIcon className="w-5 h-5 text-green-600 dark:text-green-400" />} label="Open" sub="Full-screen preview / editor" />
            <SheetAction onClick={onViewDetails} iconBg="bg-slate-100 dark:bg-zinc-800" icon={<EyeIcon className="w-5 h-5 text-slate-600 dark:text-zinc-300" />} label="Document Details" sub="Preview pane with analysis and history" />
            <SheetAction onClick={onEdit} iconBg="bg-primary-100 dark:bg-primary-900/30" icon={<EditIcon className="w-5 h-5 text-primary-600 dark:text-primary-400" />} label="Edit in DraftPro" sub="DOCX files open in the editor" />
            <SheetAction onClick={onRename} iconBg="bg-slate-100 dark:bg-zinc-800" icon={<svg className="w-5 h-5 text-slate-600 dark:text-zinc-300" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 11-3.536 3.536L6.5 13.5V17h3.5l7.071-7.071z" /></svg>} label="Rename" />
            <SheetAction onClick={onMove} iconBg="bg-slate-100 dark:bg-zinc-800" icon={<svg className="w-5 h-5 text-slate-600 dark:text-zinc-300" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4" /></svg>} label="Move to…" sub="File it into another folder" />
            {unassigned && (
                <SheetAction onClick={onLinkToMatter} iconBg="bg-primary-100 dark:bg-primary-900/30" icon={<LinkIcon className="w-5 h-5 text-primary-600 dark:text-primary-400" />} label="Link to Matter" sub="File into a matter folder" />
            )}
            {doc.file && (
                <SheetAction onClick={onDownload} iconBg="bg-green-100 dark:bg-green-900/30" icon={<DownloadIcon className="w-5 h-5 text-green-600 dark:text-green-400" />} label="Download / Export" />
            )}
            <SheetAction onClick={onDelete} danger iconBg="bg-red-100 dark:bg-red-900/30" icon={<TrashIcon className="w-5 h-5 text-red-600 dark:text-red-400" />} label="Delete" />
        </div>
        <div className="p-3 border-t border-slate-100 dark:border-zinc-800">
            <Button variant="bare"  onClick={onClose} className="w-full py-3 text-sm font-bold text-slate-500 dark:text-zinc-400 bg-slate-100 dark:bg-zinc-800 rounded-lg hover:bg-slate-200 dark:hover:bg-zinc-700 transition-colors">Cancel</Button>
        </div>
    </SheetShell>
);

export interface FolderMenuSheetProps {
    node: FolderNode;
    onClose: () => void;
    onOpen: () => void;
    onRename: () => void;
    onDelete: () => void;
}

export const FolderMenuSheet: React.FC<FolderMenuSheetProps> = ({ node, onClose, onOpen, onRename, onDelete }) => {
    const isCustom = node.kind === 'custom';
    return (
        <SheetShell onClose={onClose}>
            <div className="px-5 py-3 border-b border-slate-100 dark:border-zinc-800">
                <div className="flex items-center gap-2">
                    <LargeFolderIcon className={`w-5 h-5 ${FOLDER_ICON_COLORS[node.kind] || 'text-slate-400'}`} />
                    <p className="text-sm font-bold text-slate-900 dark:text-white truncate">{node.label}</p>
                </div>
                <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                    {node.totalDocs} item{node.totalDocs !== 1 ? 's' : ''}
                    {isCustom ? ' · custom folder' : node.kind === 'matter' ? ' · auto-generated from the matter' : ' · files with no matter'}
                </p>
            </div>
            <div className="py-2">
                <SheetAction onClick={onOpen} iconBg="bg-primary-100 dark:bg-primary-900/30" icon={<ChevronRightIcon className="w-5 h-5 text-primary-600 dark:text-primary-400" />} label="Open" />
                <SheetAction onClick={onRename} iconBg="bg-slate-100 dark:bg-zinc-800" icon={<svg className="w-5 h-5 text-slate-600 dark:text-zinc-300" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 11-3.536 3.536L6.5 13.5V17h3.5l7.071-7.071z" /></svg>} label="Rename" sub={isCustom ? undefined : 'Matter folders name themselves from the matter'} />
                {isCustom && (
                    <SheetAction onClick={onDelete} danger iconBg="bg-red-100 dark:bg-red-900/30" icon={<TrashIcon className="w-5 h-5 text-red-600 dark:text-red-400" />} label="Delete Folder" sub="Files inside move to General / Unassigned" />
                )}
            </div>
            <div className="p-3 border-t border-slate-100 dark:border-zinc-800">
                <Button variant="bare"  onClick={onClose} className="w-full py-3 text-sm font-bold text-slate-500 dark:text-zinc-400 bg-slate-100 dark:bg-zinc-800 rounded-lg hover:bg-slate-200 dark:hover:bg-zinc-700 transition-colors">Cancel</Button>
            </div>
        </SheetShell>
    );
};

// ─── Modal shell (rename / move / new folder) ────────────────────────────────

export const ModalShell: React.FC<{ title: string; onClose: () => void; children: React.ReactNode }> = ({ title, onClose, children }) => (
    <div className={`fixed inset-0 ${Z_CLASS.modal} flex items-end sm:items-center justify-center animate-in fade-in duration-200 p-4`}>
        <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={onClose} />
        <div className="relative w-full sm:max-w-md bg-white dark:bg-zinc-900 rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-200 dark:border-zinc-700 p-5 max-h-[85vh] overflow-y-auto animate-in slide-in-from-bottom sm:zoom-in-95 duration-300">
            <div className="flex items-center justify-between mb-4">
                <h3 className="text-base font-bold text-slate-900 dark:text-white">{title}</h3>
                <Button variant="bare"  onClick={onClose} className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-zinc-800" aria-label="Close">
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" /></svg>
                </Button>
            </div>
            {children}
        </div>
    </div>
);

// ─── Move modal (folder picker) ─────────────────────────────────────────────

export interface MoveModalProps {
    doc: Document;
    tree: FolderNode;
    mattersOnly?: boolean;
    onClose: () => void;
    onMove: (node: FolderNode) => void;
}

export const MoveModal: React.FC<MoveModalProps> = ({ doc, tree, mattersOnly, onClose, onMove }) => {
    const [filter, setFilter] = useState('');
    const q = filter.trim().toLowerCase();
    const matterNodes = tree.children.filter(n => n.kind === 'matter');
    const general = tree.children.find(n => n.kind === 'general');
    const customNodes = tree.children.filter(n => n.kind === 'custom');
    const filteredMatterNodes = q
        ? matterNodes.filter(n => n.label.toLowerCase().includes(q) || (n.suitNumber || '').toLowerCase().includes(q))
        : matterNodes;

    const Row: React.FC<{ node: FolderNode; bold?: boolean }> = ({ node, bold }) => (
        <Button variant="bare" 
            onClick={() => onMove(node)}
            className={`w-full flex items-center gap-2 px-3 py-2.5 rounded-lg text-left transition-colors hover:bg-primary-50 dark:hover:bg-primary-900/20 ${bold ? 'font-bold' : ''}`}
        >
            <LargeFolderIcon className={`w-4 h-4 flex-shrink-0 ${FOLDER_ICON_COLORS[node.kind] || 'text-slate-400'}`} />
            <span className="flex-1 min-w-0 truncate text-sm text-slate-700 dark:text-zinc-200">{node.label}</span>
            {node.suitNumber && <span className="text-2xs text-slate-400 flex-shrink-0 hidden sm:inline">{node.suitNumber}</span>}
        </Button>
    );

    return (
        <ModalShell title={`Move "${doc.title}"`} onClose={onClose}>
            <Input styleVariant="bare" 
                autoFocus={!mattersOnly}
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder="Filter matters by name or suit number…"
                inputClassName="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 rounded-lg focus:ring-2 focus:ring-primary-500 mb-3"
            />
            <div className="max-h-80 overflow-y-auto custom-scrollbar border border-slate-200 dark:border-zinc-700 rounded-lg p-1.5 space-y-0.5">
                <p className="px-3 py-1.5 text-2xs font-black uppercase tracking-widest text-slate-400">Matter folders</p>
                {filteredMatterNodes.length === 0 && <p className="px-3 py-2 text-xs text-slate-400 italic">No matters match "{filter}".</p>}
                {filteredMatterNodes.map(node => <Row key={node.id} node={node} bold />)}
                {!mattersOnly && (
                    <>
                        <p className="px-3 py-1.5 mt-2 text-2xs font-black uppercase tracking-widest text-slate-400">Other destinations</p>
                        {general && <Row node={general} bold />}
                        {customNodes.map(node => <Row key={node.id} node={node} />)}
                    </>
                )}
            </div>
            <p className="mt-3 text-xs text-slate-400">
                Moving a file into a matter folder keeps it linked to that matter; moving to General / Unassigned clears the link.
            </p>
            <div className="flex justify-end mt-4">
                <Button variant="bare"  onClick={onClose} className="px-4 py-2 text-sm font-bold rounded-lg bg-slate-100 dark:bg-zinc-700 text-slate-600 dark:text-zinc-300 hover:bg-slate-200">Cancel</Button>
            </div>
        </ModalShell>
    );
};
