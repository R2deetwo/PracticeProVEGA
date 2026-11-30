import React, { useState } from 'react';
import { Document } from '../../types';
import {
    DocumentIcon, LargeFolderIcon, EditIcon, TrashIcon, DownloadIcon, EyeIcon, ShareIcon,
    ChevronDownIcon, ChevronRightIcon, ArrowsExpandIcon, LinkIcon, UserUploadIcon,
    SparklesIcon, ImageIcon, ChartBarIcon, UserCircleIcon,
} from '../../constants';
import Tooltip from '../Tooltip';
import { Button, Input } from '../ui';
import { Table, TableHeader, TableHead, TableBody, TableRow, TableCell } from '../ui/Table';
import { formatBytes, formatDateSafe, fileExtensionSafe } from '../../utils/formatting';
import { FolderNode, STANDARD_SUBFOLDERS } from '../../utils/documentFolderTree';
import { Z_CLASS } from '../../overlays/constants';

// ─────────────────────────────────────────────────────────────────────────────
// fileManagerParts.tsx — presentational building blocks of the Drive-style
// Documents file manager (Round 39). Everything here is pure UI: callbacks in,
// pixels out. All tree/data logic lives in documentFolderTree.ts +
// DocumentsFileManager.tsx.
// ─────────────────────────────────────────────────────────────────────────────

// Light-mode aesthetic per the owner's craft spec: white cards, hairline
// borders, slate-900 titles, slate-500 metadata. Dark classes preserved.
const CARD = 'bg-white dark:bg-zinc-800/60 border border-slate-200 dark:border-zinc-700 rounded-lg hover:border-primary-400/70 hover:shadow-sm transition-all';
const GRID_COLS = 'grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-2 sm:gap-3';
const KEBAB = 'p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:text-slate-200 dark:hover:bg-zinc-700 transition-colors flex-shrink-0';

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
    subfolder: 'text-amber-400',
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
    const isMatter = node.kind === 'matter';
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
                <div className="flex items-center gap-2 min-w-0">
                    <LargeFolderIcon className={`w-7 h-7 ${iconColor} flex-shrink-0`} />
                    {node.kind === 'general' && <UserCircleIcon className="w-3.5 h-3.5 text-slate-300 absolute" />}
                </div>
                <Button variant="bare"  onClick={(e) => { e.stopPropagation(); onMenu(); }} className={KEBAB} aria-label="Folder options">
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M12 6h.01M12 12h.01M12 18h.01" />
                    </svg>
                </Button>
            </div>
            <Tooltip text={node.label}>
                <p className="text-sm font-bold text-slate-900 dark:text-white leading-tight line-clamp-2 break-words">
                    {isMatter ? (
                        <>
                            <span className="block truncate">{node.matter?.title || node.label}</span>
                            <span className="block text-xs font-semibold text-slate-500 dark:text-zinc-400 truncate">
                                {node.matter ? `— ${node.matter.subCategory || node.matter.type}` : ''}
                            </span>
                        </>
                    ) : node.label}
                </p>
            </Tooltip>
            <div className="mt-auto flex flex-wrap items-center gap-1.5 text-3xs text-slate-500 dark:text-zinc-400">
                {isMatter && node.suitNumber && (
                    <Tooltip text={node.suitNumber}>
                        <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-zinc-700 border border-slate-200 dark:border-zinc-600 font-bold max-w-[120px] truncate">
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
                <p className="text-sm font-semibold text-slate-800 dark:text-white leading-tight line-clamp-2 break-words min-h-[2rem]">{doc.title}</p>
            </Tooltip>
            <div className="mt-auto flex flex-wrap items-center gap-1.5 text-3xs text-slate-500 dark:text-zinc-400">
                <DocStatusBadge doc={doc} categoryName={categoryName} />
                <span className="truncate">{matterHint || formatDateSafe(doc.dateFiled)}</span>
                {doc.file && <span className="flex-shrink-0">· {formatBytes(doc.file.size)}</span>}
            </div>
            {showAssign && onAssignToMatter && (
                <Button variant="bare" 
                    onClick={(e) => { e.stopPropagation(); onAssignToMatter(); }}
                    className="w-full mt-1 flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-lg bg-primary-50 dark:bg-primary-900/30 text-primary-700 dark:text-primary-300 border border-primary-200 dark:border-primary-800 text-3xs font-black uppercase tracking-wide hover:bg-primary-100 transition-colors"
                >
                    <LinkIcon className="w-3.5 h-3.5" /> Assign to Matter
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

// ─── List content (compact table) ───────────────────────────────────────────

export interface FolderListContentProps {
    current: FolderNode;
    visibleFolders: FolderNode[];
    docFiles: Document[];
    selectedDocId: string | null;
    isTouch: boolean;
    categoryName: (id?: string) => string | undefined;
    matterLabel: string;
    sortKey: 'name' | 'modified';
    sortDir: 'asc' | 'desc';
    onToggleSort: (key: 'name' | 'modified') => void;
    onOpenFolder: (node: FolderNode) => void;
    onSelect: (doc: Document) => void;
    onOpen: (doc: Document) => void;
    onMenu: (doc: Document) => void;
    onFolderMenu: (node: FolderNode) => void;
    onAssignToMatter: (doc: Document) => void;
}

const SortHeader: React.FC<{ label: string; sortKey: string; activeKey: string; dir: 'asc' | 'desc'; onToggle: () => void; className?: string }> = ({ label, sortKey, activeKey, dir, onToggle, className }) => (
    <TableHead sortable onClick={onToggle} className={`text-left ${className || ''}`}>
        <span className={`inline-flex items-center gap-1 font-black ${sortKey === activeKey ? 'text-primary-600 dark:text-primary-400' : 'text-slate-400 hover:text-slate-600'}`}>
            {label}
            {sortKey === activeKey && <ChevronDownIcon className={`w-3 h-3 transition-transform ${dir === 'asc' ? 'rotate-180' : ''}`} />}
        </span>
    </TableHead>
);

export const FolderListContent: React.FC<FolderListContentProps> = ({
    current, visibleFolders, docFiles, selectedDocId, isTouch, categoryName, matterLabel,
    sortKey, sortDir, onToggleSort, onOpenFolder, onSelect, onOpen, onMenu, onFolderMenu, onAssignToMatter,
}) => {
    const showAssign = current.kind === 'general' || current.kind === 'root';
    return (
        <div className="pb-24">
            {visibleFolders.length > 0 && (
                <div className="mb-4">
                    <SectionLabel label={current.kind === 'root' ? 'Folders' : 'Subfolders'} count={visibleFolders.length} />
                    <div className="space-y-1">
                        {visibleFolders.map(node => (
                            <div key={node.id} className={`flex items-center gap-3 p-3 ${CARD} cursor-pointer group`}>
                                <Button variant="bare"  onClick={() => onOpenFolder(node)} className="flex items-center gap-3 flex-1 min-w-0 text-left">
                                    <LargeFolderIcon className={`w-5 h-5 ${FOLDER_ICON_COLORS[node.kind] || 'text-slate-400'} flex-shrink-0`} />
                                    <div className="min-w-0 flex-1">
                                        <p className="text-sm font-bold text-slate-900 dark:text-white truncate">{node.label}</p>
                                        <p className="text-3xs text-slate-500 dark:text-zinc-400 truncate">
                                            {node.suitNumber ? `${node.suitNumber} · ` : ''}{node.totalDocs} item{node.totalDocs !== 1 ? 's' : ''}
                                            {node.lastModified ? ` · modified ${formatDateSafe(node.lastModified)}` : ''}
                                        </p>
                                    </div>
                                    {node.kind === 'matter' && node.children.length > 0 && (
                                        <span className="text-2xs text-slate-400 flex-shrink-0 hidden sm:inline">{node.children.length} subfolders</span>
                                    )}
                                </Button>
                                <Button variant="bare"  onClick={(e) => { e.stopPropagation(); onFolderMenu(node); }} className={KEBAB} aria-label="Folder options">
                                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                        <path strokeLinecap="round" strokeLinejoin="round" d="M12 6h.01M12 12h.01M12 18h.01" />
                                    </svg>
                                </Button>
                            </div>
                        ))}
                    </div>
                </div>
            )}
            {docFiles.length > 0 ? (
                <div>
                    <SectionLabel label="Files" count={docFiles.length} />
                    <div className="overflow-x-auto custom-scrollbar border border-slate-200 dark:border-zinc-700 rounded-lg bg-white dark:bg-zinc-800/60">
                        <Table density="compact">
                            <TableHeader className="bg-slate-50 dark:bg-zinc-900/60 border-b border-slate-200 dark:border-zinc-700">
                                <tr>
                                    <SortHeader label="Name" sortKey={sortKey} activeKey="name" dir={sortDir} onToggle={() => onToggleSort('name')} className="!px-2" />
                                    <SortHeader label={`${matterLabel} / Party`} sortKey={sortKey} activeKey="matter" dir={sortDir} onToggle={() => onToggleSort('name')} className="hidden md:table-cell !px-2" />
                                    <TableHead className="hidden sm:table-cell !px-2">Category / Status</TableHead>
                                    <SortHeader label="Last Modified" sortKey={sortKey} activeKey="modified" dir={sortDir} onToggle={() => onToggleSort('modified')} className="hidden sm:table-cell !px-2" />
                                    <TableHead className="w-10 !px-1" />
                                </tr>
                            </TableHeader>
                            <TableBody>
                                {docFiles.map(doc => {
                                    const mId = doc.matterId || doc.matter?.id;
                                    const selected = selectedDocId === doc.id;
                                    return (
                                        <TableRow
                                            key={doc.id}
                                            hover
                                            className={`cursor-pointer ${selected ? 'bg-primary-50/60 dark:bg-primary-900/20' : ''}`}
                                            onClick={() => (isTouch ? onOpen(doc) : onSelect(doc))}
                                            onDoubleClick={() => onOpen(doc)}
                                        >
                                            <TableCell className="!px-2 !py-2.5">
                                                <div className="flex items-center gap-2 min-w-0 max-w-[260px]">
                                                    {getFileIcon(doc.file?.name || doc.title, doc.file?.type)}
                                                    <Tooltip text={doc.title}>
                                                        <span className="text-sm font-semibold text-slate-800 dark:text-zinc-100 truncate">{doc.title}</span>
                                                    </Tooltip>
                                                    {doc.analysisState === 'complete' && <SparklesIcon className="w-3 h-3 text-purple-500 flex-shrink-0" />}
                                                </div>
                                            </TableCell>
                                            <TableCell className="hidden md:table-cell !px-2 !py-2.5">
                                                {mId ? (
                                                    <span className="text-xs text-slate-500 dark:text-zinc-400 truncate">{doc.matter?.title || mId}</span>
                                                ) : showAssign ? (
                                                    <Button variant="bare" 
                                                        onClick={(e) => { e.stopPropagation(); onAssignToMatter(doc); }}
                                                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-3xs font-black uppercase border bg-primary-50 text-primary-700 border-primary-200 dark:bg-primary-900/30 dark:text-primary-300 dark:border-primary-800"
                                                    >
                                                        <LinkIcon className="w-3 h-3" /> Assign
                                                    </Button>
                                                ) : (
                                                    <span className="text-xs text-slate-300 dark:text-zinc-600">—</span>
                                                )}
                                            </TableCell>
                                            <TableCell className="hidden sm:table-cell !px-2 !py-2.5">
                                                <DocStatusBadge doc={doc} categoryName={categoryName(doc.categoryId)} />
                                            </TableCell>
                                            <TableCell className="hidden sm:table-cell !px-2 !py-2.5">
                                                <span className="text-xs text-slate-500 dark:text-zinc-400 whitespace-nowrap">{formatDateSafe(doc.dateFiled)}</span>
                                            </TableCell>
                                            <TableCell className="w-10 !px-1 !py-1.5">
                                                <Button variant="bare"  onClick={(e) => { e.stopPropagation(); onMenu(doc); }} className={KEBAB} aria-label="More options">
                                                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                                        <path strokeLinecap="round" strokeLinejoin="round" d="M12 6h.01M12 12h.01M12 18h.01" />
                                                    </svg>
                                                </Button>
                                            </TableCell>
                                        </TableRow>
                                    );
                                })}
                            </TableBody>
                        </Table>
                    </div>
                </div>
            ) : visibleFolders.length === 0 ? (
                <div className="py-16 flex flex-col items-center text-center">
                    <LargeFolderIcon className="w-12 h-12 text-slate-200 dark:text-zinc-700 mb-3" />
                    <p className="text-sm font-bold text-slate-500">This folder is empty</p>
                    <p className="text-xs text-slate-400 mt-1">Upload a file or create a document with + New.</p>
                </div>
            ) : null}
        </div>
    );
};

// ─── Search results ─────────────────────────────────────────────────────────

export interface SearchResultsProps {
    hits: { doc: Document; field: string }[];
    folderHits: FolderNode[];
    docs: Document[];
    view: 'grid' | 'list';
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
                    <div className="space-y-1">
                        {folderHits.map(node => (
                            <Button variant="bare"  key={node.id} onClick={() => onOpenFolder(node)}
                                className={`w-full flex items-center gap-3 p-3 ${CARD} text-left`}>
                                <LargeFolderIcon className={`w-5 h-5 ${FOLDER_ICON_COLORS[node.kind] || 'text-slate-400'} flex-shrink-0`} />
                                <div className="min-w-0 flex-1">
                                    <p className="text-sm font-bold text-slate-900 dark:text-white truncate">{node.label}</p>
                                    <p className="text-3xs text-slate-500 dark:text-zinc-400 truncate">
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
                    <div className="space-y-1">
                        {hits.map(h => (
                            <Button variant="bare"  key={h.doc.id}
                                onClick={() => (isTouch ? onOpen(h.doc) : onSelect(h.doc))}
                                onDoubleClick={() => onOpen(h.doc)}
                                className={`w-full flex items-center gap-3 p-3 ${CARD} text-left ${selectedDocId === h.doc.id ? 'ring-2 ring-primary-400 border-primary-400' : ''}`}>
                                {getFileIcon(h.doc.file?.name || h.doc.title, h.doc.file?.type)}
                                <div className="min-w-0 flex-1">
                                    <p className="text-sm font-semibold text-slate-800 dark:text-zinc-100 truncate">{h.doc.title}</p>
                                    <p className="text-3xs text-slate-500 dark:text-zinc-400 truncate">
                                        {formatDateSafe(h.doc.dateFiled)}{h.doc.file ? ` · ${formatBytes(h.doc.file.size)}` : ''}
                                    </p>
                                </div>
                                <span className="text-2xs font-bold text-primary-500 flex-shrink-0 hidden sm:inline">{fieldLabel[h.field]}</span>
                            </Button>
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
    const [expanded, setExpanded] = useState<Set<string>>(new Set());
    const [filter, setFilter] = useState('');
    const toggle = (id: string) => setExpanded(prev => {
        const next = new Set(prev);
        if (next.has(id)) next.delete(id); else next.add(id);
        return next;
    });
    const q = filter.trim().toLowerCase();
    const matterNodes = tree.children.filter(n => n.kind === 'matter');
    const general = tree.children.find(n => n.kind === 'general');
    const customNodes = tree.children.filter(n => n.kind === 'custom');
    const filteredMatterNodes = q
        ? matterNodes.filter(n => n.label.toLowerCase().includes(q) || (n.suitNumber || '').toLowerCase().includes(q))
        : matterNodes;

    const Row: React.FC<{ node: FolderNode; indent?: number; bold?: boolean }> = ({ node, indent = 0, bold }) => (
        <Button variant="bare" 
            onClick={() => onMove(node)}
            className={`w-full flex items-center gap-2 px-3 py-2.5 rounded-lg text-left transition-colors hover:bg-primary-50 dark:hover:bg-primary-900/20 ${bold ? 'font-bold' : ''}`}
            style={{ paddingLeft: `${indent * 16 + 12}px` }}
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
                {filteredMatterNodes.map(node => (
                    <div key={node.id}>
                        <div className="flex items-center">
                            <Button variant="bare"  onClick={() => onMove(node)} className="flex-1 min-w-0 text-left" title={`File at the ${node.label} level`}>
                                <div className="flex items-center gap-2 px-3 py-2.5 rounded-lg transition-colors hover:bg-primary-50 dark:hover:bg-primary-900/20">
                                    <LargeFolderIcon className="w-4 h-4 text-amber-500 flex-shrink-0" />
                                    <span className="flex-1 min-w-0 truncate text-sm font-bold text-slate-700 dark:text-zinc-200">{node.label}</span>
                                    {node.suitNumber && <span className="text-2xs text-slate-400 flex-shrink-0 hidden sm:inline">{node.suitNumber}</span>}
                                </div>
                            </Button>
                            <Button variant="bare"  onClick={() => toggle(node.id)} className="p-2 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-zinc-700" aria-label="Toggle subfolders" title="Pick a standard subfolder">
                                <ChevronDownIcon className={`w-4 h-4 transition-transform ${expanded.has(node.id) ? '' : '-rotate-90'}`} />
                            </Button>
                        </div>
                        {expanded.has(node.id) && (
                            <div className="space-y-0.5 pb-1">
                                {STANDARD_SUBFOLDERS.map(sub => (
                                    <Row key={`${node.id}:${sub.key}`} node={{
                                        id: `${node.id}:${sub.key}`,
                                        kind: 'subfolder',
                                        label: sub.label,
                                        matter: node.matter,
                                        subKey: sub.key,
                                        docs: [], totalDocs: 0, children: [],
                                    } as FolderNode} indent={1} />
                                ))}
                            </div>
                        )}
                    </div>
                ))}
                {!mattersOnly && (
                    <>
                        <p className="px-3 py-1.5 mt-2 text-2xs font-black uppercase tracking-widest text-slate-400">Other destinations</p>
                        {general && <Row node={general} bold />}
                        {customNodes.map(node => <Row key={node.id} node={node} />)}
                    </>
                )}
            </div>
            <p className="mt-3 text-xs text-slate-400">
                Moving files a matter folder keeps them linked to that matter; moving to General / Unassigned clears the link.
            </p>
            <div className="flex justify-end mt-4">
                <Button variant="bare"  onClick={onClose} className="px-4 py-2 text-sm font-bold rounded-lg bg-slate-100 dark:bg-zinc-700 text-slate-600 dark:text-zinc-300 hover:bg-slate-200">Cancel</Button>
            </div>
        </ModalShell>
    );
};
