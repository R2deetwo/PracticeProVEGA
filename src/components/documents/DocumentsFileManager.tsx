import React, { useState, useMemo, useRef, useCallback, useEffect } from 'react';
import { Document, Matter, DocumentCategory, DocumentFolder, User, UserRole } from '../../types';
import {
    PlusIcon, SearchIcon, LargeFolderIcon, EditIcon, UploadIcon,
    ChevronRightIcon, ChevronLeftIcon, GridIcon, ListIcon,
} from '../../constants';
import { useUI } from '../../contexts/UIContext';
import { useDocumentState } from '../../contexts/DocumentContext';
import { Button, Input, Select } from '../ui';
import { dateSortKeySafe } from '../../utils/formatting';
import {
    buildFolderTree, flattenTree, breadcrumbNodes, searchDocuments, searchFolders,
    FolderNode,
} from '../../utils/documentFolderTree';
import { Z_CLASS } from '../../overlays/constants';
import {
    ModalShell, DocMenuSheet, FolderMenuSheet, MoveModal,
    FolderGridContent, FolderRowsContent, SearchResults,
} from './fileManagerParts';

// ─────────────────────────────────────────────────────────────────────────────
// DocumentsFileManager — the Google Drive–style middle panel of Documents
// (Round 39; Round 40 legibility pass; Round 41 Stitch-craft pass
// 2026-12-01 — the owner's Google Stitch mockup: richer file rows (badge →
// bold title → parties subtitle → hairline divider → size/ext + date footer),
// folder rows with icon tiles + chevrons, and search file matches grouped
// under their parent folder). The hierarchy is VIRTUAL
// and FLAT (derived from matters/documents/custom folders — see
// src/utils/documentFolderTree.ts): each matter's documents sit directly
// inside its folder, so existing files organize themselves on first paint,
// with no migration and no forced subfolders.
//
// Layout per folder level:
//   [Breadcrumb bar]  Documents › Chinedu & Sons — Commercial Litigation
//   [Toolbar]         search(+scope) | sort · view · My/All | + New
//   [Content]         ROW CARDS by default (spacious horizontal rows) — Grid
//                    view optional (wide cards, clean line-clamp-2 titles)
//
// Presentational subcomponents live in ./fileManagerParts.tsx.
// ─────────────────────────────────────────────────────────────────────────────

export interface DocumentsFileManagerProps {
    documents: Document[];
    matters: Matter[];
    categories: DocumentCategory[];
    folders: DocumentFolder[];
    currentUser: User | null;
    /** e.g. terminology.matter → "Matter" / "Property" per product. */
    matterLabel: string;
    onViewDetails: (id: string) => void;
    onDownload: (doc: Document) => void;
    onEdit: (doc: Document) => void;
    onDelete: (doc: Document) => void;
    onUploadFiles: (files: File[], ctx: { matterId?: string; categoryId?: string }) => void;
    onCreateDocument: (ctx: { matterId?: string; categoryId?: string }) => void;
    onQuickPreview: (doc: Document) => void;
}

type SortKey = 'name' | 'modified';

const isTouchDevice = () => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    try { return window.matchMedia('(pointer: coarse)').matches; } catch { return false; }
};

export const DocumentsFileManager: React.FC<DocumentsFileManagerProps> = ({
    documents, matters, categories, folders, currentUser, matterLabel,
    onViewDetails, onDownload, onEdit, onDelete, onUploadFiles, onCreateDocument, onQuickPreview,
}) => {
    const { addToast } = useUI();
    const { documentActions } = useDocumentState();

    // ─── Navigation state ────────────────────────────────────────────────
    const [path, setPath] = useState<string[]>([]);
    // Round 40: ROWS is the default presentation (spacious horizontal row
    // cards); grid is optional. The -v2 storage key deliberately ignores the
    // Round 39 saved value — that key was auto-written as 'grid' for every
    // user on mount, so honoring it would keep the cramped tiles forever.
    const [view, setView] = useState<'rows' | 'grid'>(() => {
        if (typeof localStorage !== 'undefined') {
            const saved = localStorage.getItem('pp-docs-filemanager-view-v2');
            if (saved === 'rows' || saved === 'grid') return saved;
        }
        return 'rows';
    });
    useEffect(() => {
        try { localStorage.setItem('pp-docs-filemanager-view-v2', view); } catch { /* private mode */ }
    }, [view]);

    const [sortKey, setSortKey] = useState<SortKey>('modified');
    const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
    const [search, setSearch] = useState('');
    const [searchScope, setSearchScope] = useState<'folder' | 'all'>('all');
    const [assignmentFilter, setAssignmentFilter] = useState<'all' | 'my'>(
        currentUser?.role === UserRole.Admin ? 'all' : 'my'
    );

    const [selectedDocId, setSelectedDocId] = useState<string | null>(null);
    const [newMenuOpen, setNewMenuOpen] = useState(false);
    const [menuDoc, setMenuDoc] = useState<Document | null>(null);
    const [folderMenuNode, setFolderMenuNode] = useState<FolderNode | null>(null);
    const [renameTarget, setRenameTarget] = useState<Document | null>(null);
    const [renameValue, setRenameValue] = useState('');
    const [moveTarget, setMoveTarget] = useState<Document | null>(null);
    const [linkToMatterTarget, setLinkToMatterTarget] = useState<Document | null>(null);
    const [newFolderOpen, setNewFolderOpen] = useState(false);
    const [newFolderName, setNewFolderName] = useState('');
    const [folderRenameTarget, setFolderRenameTarget] = useState<FolderNode | null>(null);

    // HTML5 drag-and-drop (pointer-fine devices; touch uses ⋮ → Move to…).
    const [dragDocId, setDragDocId] = useState<string | null>(null);
    const [dropTargetId, setDropTargetId] = useState<string | null>(null);
    const isTouch = useMemo(isTouchDevice, []);

    const fileInputRef = useRef<HTMLInputElement>(null);

    // ─── Assignment filter (My/All — parity with the pre-Round-39 list) ──
    const scopedDocuments = useMemo(() => {
        if (assignmentFilter === 'all') return documents;
        return documents.filter(d => {
            const isUploadedByMe = d.uploadedBy === currentUser?.id;
            const isAssignedToMe = d.assignedUsers?.includes(currentUser?.id || '');
            const mId = d.matterId || d.matter?.id;
            const isMatterAssignedToMe = mId && matters.find(m => m.id === mId)?.assignedUsers?.includes(currentUser?.id || '');
            return isUploadedByMe || isAssignedToMe || isMatterAssignedToMe;
        });
    }, [documents, assignmentFilter, currentUser?.id, matters]);

    // ─── The virtual tree ────────────────────────────────────────────────
    const tree = useMemo(() => buildFolderTree({
        documents: scopedDocuments,
        matters,
        customFolders: folders,
    }), [scopedDocuments, matters, folders]);

    const flat = useMemo(() => flattenTree(tree), [tree]);
    const crumbs = useMemo(() => breadcrumbNodes(tree, path), [tree, path]);
    // Round 41: which folder each document lives in — used by the grouped
    // search results ("Matches in <folder>" + View-folder link).
    const parentByDocId = useMemo(() => {
        const m = new Map<string, FolderNode>();
        const visit = (node: FolderNode) => {
            node.docs.forEach(d => m.set(d.id, node));
            node.children.forEach(visit);
        };
        visit(tree);
        return m;
    }, [tree]);
    const current: FolderNode = path.length ? (flat.get(path[path.length - 1]) || tree) : tree;

    const navigateTo = useCallback((nodeId: string) => {
        // Jump to any breadcrumb/ancestor level directly (root = clear).
        if (nodeId === 'root') { setPath([]); }
        else {
            const idx = path.indexOf(nodeId);
            if (idx >= 0) setPath(path.slice(0, idx + 1));
            else setPath(p => [...p, nodeId]);
        }
        setSearch('');
        setSelectedDocId(null);
    }, [path]);

    const openFolder = useCallback((node: FolderNode) => {
        setPath(p => [...p, node.id]);
        setSearch('');
        setSelectedDocId(null);
    }, []);

    // ─── Sorting ──────────────────────────────────────────────────────────
    const sortDocs = useCallback((docs: Document[]) => {
        const mul = sortDir === 'asc' ? 1 : -1;
        return [...docs].sort((a, b) => {
            if (sortKey === 'name') return mul * (a.title || '').localeCompare(b.title || '');
            return mul * (dateSortKeySafe(a.dateFiled) - dateSortKeySafe(b.dateFiled));
        });
    }, [sortKey, sortDir]);

    const visibleFolders = useMemo(() => {
        if (current.kind === 'root') return tree.children;
        return current.children;
    }, [current, tree]);

    const categoryName = useCallback((id?: string) => categories.find(c => c.id === id)?.name, [categories]);

    // ─── Search ───────────────────────────────────────────────────────────
    const activeSearch = search.trim().length > 0;
    const searchHits = useMemo(() => {
        if (!activeSearch) return [];
        const scopeNode = searchScope === 'folder' ? current : undefined;
        return searchDocuments(tree, search, scopeNode, categories);
    }, [activeSearch, search, searchScope, current, tree, categories]);
    const searchFolderHits = useMemo(() => {
        if (!activeSearch || searchScope === 'folder') return [];
        return searchFolders(tree, search);
    }, [activeSearch, searchScope, search, tree]);

    // ─── File operations ──────────────────────────────────────────────────
    const updateDocument = documentActions.updateDocument;

    const performMove = useCallback(async (doc: Document, node: FolderNode) => {
        const updates: Record<string, any> = { id: doc.id };
        if (node.kind === 'matter' && node.matter) {
            updates.matterId = node.matter.id;
            updates.matter = { id: node.matter.id, title: node.matter.title };
            updates.customFolderId = null;
        } else if (node.kind === 'general') {
            updates.matterId = null;
            updates.matter = null;
            updates.customFolderId = null;
        } else if (node.kind === 'custom' && node.customFolder) {
            updates.customFolderId = node.customFolder.id;
        } else {
            return;
        }
        try {
            await updateDocument(updates as any);
            addToast(`Moved "${doc.title}" to ${node.label}.`, { type: 'success' });
        } catch {
            addToast('Could not move the document. Please try again.', { type: 'error' });
        }
    }, [categories, updateDocument, addToast]);

    const performRename = useCallback(async () => {
        if (!renameTarget) return;
        const name = renameValue.trim();
        if (!name) { addToast('Name cannot be empty.', { type: 'error' }); return; }
        try {
            await updateDocument({ id: renameTarget.id, title: name } as any);
            addToast('Renamed.', { type: 'success' });
        } catch {
            addToast('Rename failed. Please try again.', { type: 'error' });
        }
        setRenameTarget(null);
    }, [renameTarget, renameValue, updateDocument, addToast]);

    const createFolder = useCallback(async () => {
        const name = newFolderName.trim();
        if (!name) { addToast('Folder name cannot be empty.', { type: 'error' }); return; }
        try {
            await documentActions.createDocumentFolder(name);
            addToast(`Folder "${name}" created.`, { type: 'success' });
        } catch {
            addToast('Could not create the folder. Please try again.', { type: 'error' });
        }
        setNewFolderOpen(false);
        setNewFolderName('');
    }, [newFolderName, documentActions, addToast]);

    const performFolderRename = useCallback(() => {
        if (!folderRenameTarget || folderRenameTarget.kind !== 'custom' || !folderRenameTarget.customFolder) return;
        const name = newFolderName.trim();
        if (!name) { addToast('Folder name cannot be empty.', { type: 'error' }); return; }
        documentActions.renameDocumentFolder(folderRenameTarget.customFolder, name)
            .then(() => addToast('Folder renamed.', { type: 'success' }))
            .catch(() => addToast('Rename failed. Please try again.', { type: 'error' }));
        setFolderRenameTarget(null);
        setNewFolderOpen(false);
        setNewFolderName('');
    }, [folderRenameTarget, newFolderName, documentActions, addToast]);

    const deleteCustomFolder = useCallback(async (node: FolderNode) => {
        if (node.kind !== 'custom' || !node.customFolder) return;
        const contained = node.docs;
        try {
            // Zero lost files: contained documents fall back to General.
            for (const doc of contained) {
                await updateDocument({ id: doc.id, customFolderId: null } as any);
            }
            await documentActions.deleteDocumentFolder(node.customFolder.id, node.label);
            addToast(`Folder "${node.label}" deleted — ${contained.length} file${contained.length !== 1 ? 's' : ''} moved to General / Unassigned.`, { type: 'success' });
        } catch {
            addToast('Could not delete the folder. Please try again.', { type: 'error' });
        }
        setFolderMenuNode(null);
    }, [documentActions, updateDocument, addToast]);

    // ─── + New handlers (context-aware) ────────────────────────────────────
    const currentMatterId = current.kind === 'matter' ? current.matter?.id : undefined;
    const canCreateFolder = current.kind === 'root' || current.kind === 'general' || current.kind === 'custom';

    const triggerUpload = () => {
        if (fileInputRef.current) {
            if (currentMatterId) fileInputRef.current.setAttribute('data-matter-id', currentMatterId);
            else fileInputRef.current.removeAttribute('data-matter-id');
            fileInputRef.current.removeAttribute('data-category-id');
            fileInputRef.current.click();
        }
    };

    const handleFilesSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
        const files = e.target.files;
        if (!files || files.length === 0) return;
        const matterId = e.target.getAttribute('data-matter-id') || undefined;
        const categoryId = e.target.getAttribute('data-category-id') || undefined;
        onUploadFiles(Array.from(files), { matterId, categoryId });
        if (fileInputRef.current) fileInputRef.current.value = '';
    };

    // ─── Card / row interactions ─────────────────────────────────────────
    // Desktop: single click = select (+ update right inspector); double
    // click = open. Touch: single tap opens directly (owner spec §2.3).
    const onDocSingleClick = (doc: Document) => {
        setSelectedDocId(doc.id);
        onViewDetails(doc.id);
    };
    const onDocOpen = (doc: Document) => {
        setSelectedDocId(doc.id);
        onQuickPreview(doc);
    };

    const docFiles = useMemo(() => sortDocs(current.docs), [current, sortDocs]);
    const sortedSearchDocs = useMemo(() => sortDocs(searchHits.map(h => h.doc)), [searchHits, sortDocs]);

    const findDocAndMove = useCallback((docId: string, node: FolderNode) => {
        const doc = scopedDocuments.find(d => d.id === docId);
        if (doc) performMove(doc, node);
    }, [scopedDocuments, performMove]);

    // ═════════════════════════════ RENDER ═════════════════════════════════
    return (
        <div className="flex flex-col h-full min-h-0 bg-white dark:bg-zinc-900">
            <Input styleVariant="bare"  autoComplete="off" data-lpignore="true"
                type="file" ref={fileInputRef} onChange={handleFilesSelected}
                inputClassName="hidden" multiple accept=".pdf,.docx,.doc,.txt,.jpg,.jpeg,.png"
            />

            {/* ─── Breadcrumb bar ─── */}
            <div className="flex items-center gap-1 px-3 sm:px-4 py-2 border-b border-slate-100 dark:border-zinc-800 flex-shrink-0 overflow-x-auto custom-scrollbar">
                {path.length > 0 && (
                    <Button variant="bare" 
                        onClick={() => navigateTo(path.length >= 2 ? path[path.length - 2] : 'root')}
                        className="flex-shrink-0 p-1.5 rounded-lg text-slate-500 hover:text-primary-600 hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors"
                        aria-label="Back"
                        title="Back"
                    >
                        <ChevronLeftIcon className="w-4 h-4" />
                    </Button>
                )}
                <Button variant="bare" 
                    onClick={() => { setPath([]); setSearch(''); }}
                    className={`flex-shrink-0 px-2 py-1 rounded-md text-sm font-bold transition-colors ${path.length === 0
                        ? 'text-primary-700 dark:text-primary-300 bg-primary-50 dark:bg-primary-900/30'
                        : 'text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800'}`}
                >
                    Documents
                </Button>
                {crumbs.map(node => (
                    <React.Fragment key={node.id}>
                        <ChevronRightIcon className="w-3.5 h-3.5 text-slate-300 dark:text-zinc-600 flex-shrink-0" />
                        <Button variant="bare" 
                            onClick={() => navigateTo(node.id)}
                            title={node.label}
                            className="flex-shrink-0 max-w-[36vw] sm:max-w-[220px] truncate px-2 py-1 rounded-md text-sm font-bold text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors"
                        >
                            {node.label}
                        </Button>
                    </React.Fragment>
                ))}
            </div>

            {/* ─── Toolbar (Round 40: one search control + one compact control
                cluster — no more six pill clusters fighting for width) ─── */}
            <div className="flex-shrink-0 px-3 sm:px-4 py-2 border-b border-slate-100 dark:border-zinc-800">
                <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                    {/* Search + scope — ONE control: input with an attached
                        All/Folder suffix inside the same bordered container. */}
                    <div className="flex-1 min-w-0 flex items-stretch bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 rounded-lg focus-within:ring-2 focus-within:ring-primary-500 focus-within:border-transparent transition-all">
                        <div className="relative flex-1 min-w-0">
                            <SearchIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                            <Input styleVariant="bare"  autoComplete="off" data-lpignore="true"
                                type="text"
                                placeholder={`Search ${searchScope === 'folder' ? 'this folder' : 'all documents'} — titles, parties, suit numbers…`}
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                                inputClassName="w-full pl-9 pr-2 py-2 text-sm bg-transparent border-0 focus:ring-0"
                            />
                        </div>
                        {/* Round 41: clear affordance inside the search control
                            (the Stitch mockup's ✕) — one tap resets the query. */}
                        {search.length > 0 && (
                            <Button variant="bare" 
                                onClick={() => setSearch('')}
                                aria-label="Clear search" title="Clear search"
                                className="flex-shrink-0 px-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-zinc-200 transition-colors"
                            >
                                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                                </svg>
                            </Button>
                        )}
                        <div className="flex items-center gap-0.5 px-1.5 border-l border-slate-200 dark:border-zinc-700 flex-shrink-0">
                            <Button variant="bare" 
                                onClick={() => setSearchScope('all')}
                                className={`px-2 py-1 text-3xs font-black uppercase tracking-wide rounded transition-colors ${searchScope === 'all' ? 'bg-primary-600 text-white' : 'text-slate-500 hover:text-slate-700 dark:hover:text-zinc-300'}`}
                                title="Search across all documents"
                            >All</Button>
                            <Button variant="bare" 
                                onClick={() => setSearchScope('folder')}
                                className={`px-2 py-1 text-3xs font-black uppercase tracking-wide rounded transition-colors ${searchScope === 'folder' ? 'bg-primary-600 text-white' : 'text-slate-500 hover:text-slate-700 dark:hover:text-zinc-300'}`}
                                title="Search only inside the current folder"
                            >Folder</Button>
                        </div>
                    </div>

                    {/* Compact control cluster: sort · view · My/All · + New.
                        One line on desktop; on phones the cluster scrolls
                        horizontally (uncrowded, nothing hidden). */}
                    <div className="flex items-center gap-1.5 flex-shrink-0 max-w-full overflow-x-auto custom-scrollbar">
                        <Select styleVariant="bare" 
                            value={`${sortKey}:${sortDir}`}
                            onChange={(e) => {
                                const [k, d] = e.target.value.split(':');
                                setSortKey(k as SortKey);
                                setSortDir(d as 'asc' | 'desc');
                            }}
                            selectClassName="px-2 py-2 text-xs font-bold bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 rounded-lg text-slate-600 dark:text-zinc-300 focus:ring-2 focus:ring-primary-500 flex-shrink-0"
                            aria-label="Sort"
                        >
                            <option value="modified:desc">Newest first</option>
                            <option value="modified:asc">Oldest first</option>
                            <option value="name:asc">Name A→Z</option>
                            <option value="name:desc">Name Z→A</option>
                        </Select>

                        {/* Rows / Grid switcher */}
                        <div className="flex items-center bg-slate-100 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 rounded-lg overflow-hidden flex-shrink-0">
                            <Button variant="bare" 
                                onClick={() => setView('rows')}
                                title="Rows view (default)" aria-label="Rows view"
                                className={`p-2 transition-colors ${view === 'rows' ? 'bg-white dark:bg-zinc-700 text-primary-600 shadow-sm' : 'text-slate-400 hover:text-slate-600'}`}
                            ><ListIcon className="w-4 h-4" /></Button>
                            <Button variant="bare" 
                                onClick={() => setView('grid')}
                                title="Grid view" aria-label="Grid view"
                                className={`p-2 transition-colors ${view === 'grid' ? 'bg-white dark:bg-zinc-700 text-primary-600 shadow-sm' : 'text-slate-400 hover:text-slate-600'}`}
                            ><GridIcon className="w-4 h-4" /></Button>
                        </div>

                        {/* My / All */}
                        <div className="flex items-center bg-slate-100 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 rounded-lg overflow-hidden flex-shrink-0">
                            <Button variant="bare" 
                                onClick={() => setAssignmentFilter('my')}
                                className={`px-2.5 py-1.5 text-3xs font-black uppercase tracking-wide transition-colors ${assignmentFilter === 'my' ? 'bg-primary-600 text-white' : 'text-slate-500 hover:text-slate-700'}`}
                                title="Only documents I uploaded or am assigned to"
                            >My</Button>
                            <Button variant="bare" 
                                onClick={() => setAssignmentFilter('all')}
                                className={`px-2.5 py-1.5 text-3xs font-black uppercase tracking-wide transition-colors ${assignmentFilter === 'all' ? 'bg-primary-600 text-white' : 'text-slate-500 hover:text-slate-700'}`}
                                title="All documents in the firm"
                            >All</Button>
                        </div>

                        {/* + New */}
                        <div className="relative flex-shrink-0">
                            <Button variant="bare" 
                                onClick={() => setNewMenuOpen(o => !o)}
                                className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-primary-600 text-white text-xs font-bold hover:bg-primary-700 shadow-sm transition-colors"
                                aria-haspopup="menu"
                                aria-expanded={newMenuOpen}
                            >
                                <PlusIcon className="w-3.5 h-3.5" /> New
                            </Button>
                            {newMenuOpen && (
                                <>
                                    <div className={`fixed inset-0 ${Z_CLASS.panelOverlay}`} onClick={() => setNewMenuOpen(false)} />
                                    <div className={`absolute right-0 top-full mt-1 ${Z_CLASS.panelFloat} w-56 bg-white dark:bg-zinc-800 rounded-lg shadow-xl border border-slate-200 dark:border-zinc-700 py-1.5`} role="menu" aria-label="New">
                                        {/* Menu-row grammar (owner bug report 2026-12-02): Button's
                                            BASE injects justify-center, so dropdown ROWS built on
                                            <Button> must pass justify-start + text-left —
                                            otherwise the icon+label cluster paints centered. */}
                                        <Button variant="bare" 
                                            onClick={() => { setNewMenuOpen(false); onCreateDocument({ matterId: currentMatterId }); }}
                                            className="w-full flex items-center justify-start text-left gap-3 px-4 py-2.5 text-sm font-semibold text-slate-700 dark:text-zinc-200 hover:bg-slate-50 dark:hover:bg-zinc-700"
                                        >
                                            <EditIcon className="w-4 h-4 text-primary-500" /> Create Document
                                        </Button>
                                        <Button variant="bare" 
                                            onClick={() => { setNewMenuOpen(false); triggerUpload(); }}
                                            className="w-full flex items-center justify-start text-left gap-3 px-4 py-2.5 text-sm font-semibold text-slate-700 dark:text-zinc-200 hover:bg-slate-50 dark:hover:bg-zinc-700"
                                        >
                                            <UploadIcon className="w-4 h-4 text-blue-500" /> Upload File
                                        </Button>
                                        <Button variant="bare" 
                                            onClick={() => {
                                                setNewMenuOpen(false);
                                                if (!canCreateFolder) {
                                                    addToast(`Matter folders organize themselves — custom folders live at the top level or inside General.`, { type: 'info' });
                                                    return;
                                                }
                                                setNewFolderName('');
                                                setFolderRenameTarget(null);
                                                setNewFolderOpen(true);
                                            }}
                                            className={`w-full flex items-center justify-start text-left gap-3 px-4 py-2.5 text-sm font-semibold ${canCreateFolder ? 'text-slate-700 dark:text-zinc-200 hover:bg-slate-50 dark:hover:bg-zinc-700' : 'text-slate-300 dark:text-zinc-600 cursor-not-allowed'}`}
                                        >
                                            <LargeFolderIcon className="w-4 h-4 text-amber-500" /> Create Folder
                                        </Button>
                                    </div>
                                </>
                            )}
                        </div>
                    </div>
                </div>
            </div>

            {/* ─── Content ─── */}
            <div className="flex-1 overflow-y-auto custom-scrollbar p-3 sm:p-4 min-h-0">
                {activeSearch ? (
                    <SearchResults
                        hits={searchHits}
                        folderHits={searchFolderHits}
                        docs={sortedSearchDocs}
                        view={view}
                        selectedDocId={selectedDocId}
                        isTouch={isTouch}
                        categoryName={categoryName}
                        parentOf={(d) => parentByDocId.get(d.id)}
                        onOpenFolder={(node) => { setSearch(''); openFolder(node); }}
                        onSelect={onDocSingleClick}
                        onOpen={onDocOpen}
                        onMenu={setMenuDoc}
                    />
                ) : view === 'grid' ? (
                    <FolderGridContent
                        current={current}
                        visibleFolders={visibleFolders}
                        docFiles={docFiles}
                        selectedDocId={selectedDocId}
                        isTouch={isTouch}
                        dragDocId={dragDocId}
                        dropTargetId={dropTargetId}
                        categoryName={categoryName}
                        matterLabel={matterLabel}
                        onOpenFolder={openFolder}
                        onSelect={onDocSingleClick}
                        onOpen={onDocOpen}
                        onMenu={setMenuDoc}
                        onFolderMenu={setFolderMenuNode}
                        onDragStart={setDragDocId}
                        onDropOnFolder={findDocAndMove}
                        setDropTargetId={setDropTargetId}
                        onAssignToMatter={(doc) => setLinkToMatterTarget(doc)}
                    />
                ) : (
                    <FolderRowsContent
                        current={current}
                        visibleFolders={visibleFolders}
                        docFiles={docFiles}
                        selectedDocId={selectedDocId}
                        isTouch={isTouch}
                        dragDocId={dragDocId}
                        dropTargetId={dropTargetId}
                        categoryName={categoryName}
                        matterLabel={matterLabel}
                        onOpenFolder={openFolder}
                        onSelect={onDocSingleClick}
                        onOpen={onDocOpen}
                        onMenu={setMenuDoc}
                        onFolderMenu={setFolderMenuNode}
                        onDragStart={setDragDocId}
                        onDropOnFolder={findDocAndMove}
                        setDropTargetId={setDropTargetId}
                        onAssignToMatter={(doc) => setLinkToMatterTarget(doc)}
                    />
                )}
            </div>

            {/* ─── Document context sheet ─── */}
            {menuDoc && (
                <DocMenuSheet
                    doc={menuDoc}
                    unassigned={!menuDoc.matterId && !menuDoc.matter}
                    onClose={() => setMenuDoc(null)}
                    onOpen={() => { setMenuDoc(null); onDocOpen(menuDoc); }}
                    onViewDetails={() => { setMenuDoc(null); onViewDetails(menuDoc.id); }}
                    onEdit={() => { setMenuDoc(null); onEdit(menuDoc); }}
                    onRename={() => { setRenameTarget(menuDoc); setRenameValue(menuDoc.title); setMenuDoc(null); }}
                    onMove={() => { setMoveTarget(menuDoc); setMenuDoc(null); }}
                    onLinkToMatter={() => { setLinkToMatterTarget(menuDoc); setMenuDoc(null); }}
                    onDownload={() => { setMenuDoc(null); onDownload(menuDoc); }}
                    onDelete={() => { setMenuDoc(null); onDelete(menuDoc); }}
                />
            )}

            {/* ─── Folder context sheet ─── */}
            {folderMenuNode && (
                <FolderMenuSheet
                    node={folderMenuNode}
                    onClose={() => setFolderMenuNode(null)}
                    onOpen={() => { openFolder(folderMenuNode); setFolderMenuNode(null); }}
                    onRename={() => {
                        if (folderMenuNode.kind !== 'custom') {
                            addToast('Matter folders are named automatically from the matter (party — type).', { type: 'info' });
                            setFolderMenuNode(null);
                            return;
                        }
                        setNewFolderName(folderMenuNode.label);
                        setFolderRenameTarget(folderMenuNode);
                        setNewFolderOpen(true);
                        setFolderMenuNode(null);
                    }}
                    onDelete={() => deleteCustomFolder(folderMenuNode)}
                />
            )}

            {/* ─── Rename document modal ─── */}
            {renameTarget && (
                <ModalShell title="Rename Document" onClose={() => setRenameTarget(null)}>
                    <Input styleVariant="bare" 
                        autoFocus
                        value={renameValue}
                        onChange={(e) => setRenameValue(e.target.value)}
                        onKeyDown={(e) => { if (e.key === 'Enter') performRename(); }}
                        inputClassName="w-full px-3 py-2.5 text-sm bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 rounded-lg focus:ring-2 focus:ring-primary-500"
                        placeholder="Document name"
                    />
                    <div className="flex justify-end gap-2 mt-4">
                        <Button variant="bare"  onClick={() => setRenameTarget(null)} className="px-4 py-2 text-sm font-bold rounded-lg bg-slate-100 dark:bg-zinc-700 text-slate-600 dark:text-zinc-300 hover:bg-slate-200">Cancel</Button>
                        <Button variant="bare"  onClick={performRename} className="px-4 py-2 text-sm font-bold rounded-lg bg-primary-600 text-white hover:bg-primary-700">Rename</Button>
                    </div>
                </ModalShell>
            )}

            {/* ─── Move / Link-to-Matter modal ─── */}
            {(moveTarget || linkToMatterTarget) && (
                <MoveModal
                    doc={(moveTarget || linkToMatterTarget)!}
                    tree={tree}
                    mattersOnly={!!linkToMatterTarget && !moveTarget}
                    onClose={() => { setMoveTarget(null); setLinkToMatterTarget(null); }}
                    onMove={(node) => {
                        const doc = (moveTarget || linkToMatterTarget)!;
                        performMove(doc, node);
                        setMoveTarget(null);
                        setLinkToMatterTarget(null);
                    }}
                />
            )}

            {/* ─── New / rename custom folder modal ─── */}
            {newFolderOpen && (
                <ModalShell title={folderRenameTarget ? 'Rename Folder' : 'New Folder'} onClose={() => { setNewFolderOpen(false); setFolderRenameTarget(null); setNewFolderName(''); }}>
                    <Input styleVariant="bare" 
                        autoFocus
                        value={newFolderName}
                        onChange={(e) => setNewFolderName(e.target.value)}
                        onKeyDown={(e) => {
                            if (e.key !== 'Enter') return;
                            if (folderRenameTarget) performFolderRename();
                            else createFolder();
                        }}
                        inputClassName="w-full px-3 py-2.5 text-sm bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 rounded-lg focus:ring-2 focus:ring-primary-500"
                        placeholder="Folder name"
                    />
                    <p className="mt-2 text-xs text-slate-400">
                        Custom folders live at the top of Documents (or inside General) — {matterLabel} folders are generated automatically and organize themselves.
                    </p>
                    <div className="flex justify-end gap-2 mt-4">
                        <Button variant="bare"  onClick={() => { setNewFolderOpen(false); setFolderRenameTarget(null); setNewFolderName(''); }} className="px-4 py-2 text-sm font-bold rounded-lg bg-slate-100 dark:bg-zinc-700 text-slate-600 dark:text-zinc-300 hover:bg-slate-200">Cancel</Button>
                        <Button variant="bare" 
                            onClick={() => { if (folderRenameTarget) performFolderRename(); else createFolder(); }}
                            className="px-4 py-2 text-sm font-bold rounded-lg bg-primary-600 text-white hover:bg-primary-700"
                        >{folderRenameTarget ? 'Rename' : 'Create'}</Button>
                    </div>
                </ModalShell>
            )}
        </div>
    );
};
