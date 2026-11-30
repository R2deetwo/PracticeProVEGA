/**
 * documentFolderTree.ts — Google Drive–style virtual folder system for the
 * Documents section (owner spec 2026-12-01, "Documents as a cloud-storage-grade
 * file manager").
 *
 * DESIGN: the hierarchy is VIRTUAL — it is derived on the fly from the data
 * the app already has (matters + documents + custom folders), never stored
 * as a copy of itself. That is what makes §3 of the spec (backward
 * compatibility / migration) free and lossless:
 *
 *   Root
 *   ├── [Party Name] — [Matter Type]   (one auto-folder per matter)
 *   │     ├── 01 Pleadings & Court Processes
 *   │     ├── 02 Contracts & Agreements
 *   │     ├── 03 Correspondence & Notices
 *   │     ├── 04 Evidence & Exhibits
 *   │     └── 05 Drafts & Working Files
 *   ├── General / Unassigned           (docs with no resolvable matter)
 *   └── <user-created custom folders>  (persisted in the documentFolders table)
 *
 * Placement rules (first match wins):
 *   1. doc.customFolderId set → that custom folder (manual move).
 *   2. doc.matterId (or legacy doc.matter?.id) resolves to a live matter →
 *      the matter's folder, inside the subfolder the document's CATEGORY
 *      routes to (isCourtProcess wins over everything → pleadings).
 *   3. otherwise → General / Unassigned.
 *
 * A legacy document with a dangling matterId (matter since deleted) falls to
 * rule 3 — it is never lost, it just surfaces in General.
 */

import { Document, DocumentFolder, Matter } from '../types';

// ─── Standard matter subfolders (shallow 2-level hierarchy) ────────────────

export type SubfolderKey = 'pleadings' | 'contracts' | 'correspondence' | 'evidence' | 'drafts';

export interface StandardSubfolder {
    key: SubfolderKey;
    label: string;
    /** Lower-case keyword fragments matched against the CATEGORY name (and,
     *  as a fallback, the document title / file name) to route a document. */
    keywords: string[];
}

/** The five functional legal subfolders every matter folder offers. Ordered:
 *  the numbering is part of the label the owner specified. */
export const STANDARD_SUBFOLDERS: StandardSubfolder[] = [
    {
        key: 'pleadings',
        label: '01 Pleadings & Court Processes',
        keywords: ['pleading', 'court order', 'originating process', 'motion', 'writ', 'statement of claim', 'statement of defence', 'statement of defense', 'affidavit', 'judgment', 'judgement', 'ruling', 'notice of appeal', 'process'],
    },
    {
        key: 'contracts',
        label: '02 Contracts & Agreements',
        keywords: ['agreement', 'contract', 'lease', 'deed', 'title', 'memorandum', 'undertaking', 'shareholder', 'incorporation', 'cac', 'registration'],
    },
    {
        key: 'correspondence',
        label: '03 Correspondence & Notices',
        keywords: ['correspondence', 'corresp', 'letter', 'notice', 'demand', 'requisition', 'renewal', 'reminder', 'service charge', 'utility'],
    },
    {
        key: 'evidence',
        label: '04 Evidence & Exhibits',
        keywords: ['evidence', 'exhibit', 'witness', 'proof'],
    },
    {
        key: 'drafts',
        label: '05 Drafts & Working Files',
        keywords: [],
    },
];

/** Folders/files created before this feature keep whatever category they had —
 *  this maps a category name onto one of the five subfolders. isCourtProcess
 *  outranks any category. The catch-all is `drafts` (05), so an unmatched
 *  category ("Clients", "Tax/Rates", …) files under Working Files — nothing
 *  is ever dropped. */
export function routeDocumentToSubfolder(doc: Document, categoryName?: string): SubfolderKey {
    if (doc.isCourtProcess) return 'pleadings';
    const haystacks: string[] = [];
    if (categoryName) haystacks.push(categoryName.toLowerCase());
    const titleSource = doc.title || doc.file?.name || '';
    if (titleSource) haystacks.push(titleSource.toLowerCase());
    for (const hay of haystacks) {
        for (const sub of STANDARD_SUBFOLDERS) {
            if (sub.keywords.some(kw => hay.includes(kw))) return sub.key;
        }
    }
    return 'drafts';
}

/** Given a standard subfolder, pick the firm category that best files into
 *  it (used when uploading INTO a subfolder so the doc routes consistently).
 *  Returns undefined when the firm has no matching category — the caller
 *  keeps its own default. */
export function mapSubfolderToCategoryId(
    subKey: SubfolderKey,
    categories: { id: string; name: string }[]
): string | undefined {
    const sub = STANDARD_SUBFOLDERS.find(s => s.key === subKey);
    if (!sub || sub.key === 'drafts') return undefined;
    for (const kw of sub.keywords) {
        const hit = categories.find(c => c.name.toLowerCase().includes(kw));
        if (hit) return hit.id;
    }
    return undefined;
}

// ─── Auto-labeling ─────────────────────────────────────────────────────────

/** Titles that carry no information — replaced by the auto-label. */
const UNTITLED_PLACEHOLDERS = new Set([
    '', 'untitled', 'untitled document', 'untitled doc', 'new document', 'document', 'doc', 'draft', 'matter', 'file', 'new file',
]);

export function isUntitledTitle(title: string | undefined | null): boolean {
    return UNTITLED_PLACEHOLDERS.has((title || '').trim().toLowerCase());
}

/** `[Party Name] - [Document Type] - [YYYY-MM-DD]` — the owner's auto-label
 *  format. Only fires when the current title is blank/placeholder. */
export function autoLabelDocumentTitle(opts: {
    title?: string;
    matterTitle?: string;
    documentType?: string;
    date?: string;
}): string | null {
    if (!isUntitledTitle(opts.title)) return null;
    const party = (opts.matterTitle || '').trim();
    const type = (opts.documentType || '').trim();
    const date = (opts.date || '').slice(0, 10) || new Date().toISOString().slice(0, 10);
    // Never compose junk: with no party AND no type there is nothing
    // meaningful to label the file with.
    if (!party && !type) return null;
    const parts = [party, type || 'Document', date].filter(Boolean);
    return parts.join(' - ');
}

// ─── Folder tree ───────────────────────────────────────────────────────────

/** A user-created folder (root-level custom folders; parentId reserved for
 *  future nesting) — defined in types.ts and re-exported here so callers of
 *  the tree API get the type from one import. */
export type { DocumentFolder };

export type FolderKind = 'root' | 'matter' | 'general' | 'custom' | 'subfolder';

export interface FolderNode {
    /** Stable navigation id: 'root' | 'general' | 'matter:<matterId>' |
     *  'matter:<matterId>:<subKey>' | 'custom:<folderId>'. */
    id: string;
    kind: FolderKind;
    label: string;
    /** Set on matter folders. */
    matter?: Matter;
    /** Set on standard subfolders. */
    subKey?: SubfolderKey;
    /** Set on custom folders. */
    customFolder?: DocumentFolder;
    /** Metadata pill: matter/suit number (matters only). */
    suitNumber?: string;
    /** Documents filed directly in this node (subfolders hold their own). */
    docs: Document[];
    /** Documents in this node INCLUDING all descendant subfolders. */
    totalDocs: number;
    lastModified?: string;
    children: FolderNode[];
}

/** The displayed matter type — the sub-category when the workflow defines
 *  one ("Tenancy & Possession"), otherwise the MatterType. */
export function matterTypeLabel(matter: Matter): string {
    return (matter.subCategory || matter.type || '').toString().trim();
}

/** `[Party Name] — [Matter Type]` — the owner's folder naming convention.
 *  matter.title is the party/case name in this app. */
export function matterFolderLabel(matter: Matter): string {
    const party = (matter.title || '').trim();
    const type = matterTypeLabel(matter);
    if (!party) return type || 'Unnamed Matter';
    if (!type) return party;
    return `${party} — ${type}`;
}

/** Resolves a document's matter — tolerating the legacy nested snapshot
 *  (doc.matter?.id) and dangling ids. Returns null for unassigned docs. */
export function resolveDocumentMatter(doc: Document, matters: Matter[]): Matter | null {
    const mId = doc.matterId || doc.matter?.id;
    if (!mId) return null;
    return matters.find(m => m.id === mId) || null;
}

interface BuildTreeInput {
    documents: Document[];
    matters: Matter[];
    customFolders: DocumentFolder[];
    /** categoryName lookup (id → name) for routing; pass [] if unavailable. */
    categories?: { id: string; name: string }[];
}

/**
 * Builds the full virtual folder tree. Only matters that OWN at least one
 * document get a folder at root? — NO: the spec says every matter
 * "automatically generates a dedicated folder", so every non-archived matter
 * gets one (empty folders are honest structure, and they are the drop
 * targets for new work). Matters with zero docs still show, with count 0.
 */
export function buildFolderTree(input: BuildTreeInput): FolderNode {
    const { documents, matters, customFolders, categories = [] } = input;
    const categoryName = (id: string | undefined) => {
        if (!id) return undefined;
        return categories.find(c => c.id === id)?.name;
    };

    const root: FolderNode = {
        id: 'root',
        kind: 'root',
        label: 'Documents',
        docs: [],
        totalDocs: 0,
        children: [],
    };

    // ── General / Unassigned (always present) ──
    const general: FolderNode = {
        id: 'general',
        kind: 'general',
        label: 'General / Unassigned',
        docs: [],
        totalDocs: 0,
        children: [],
    };

    // ── One folder per matter, each with the 5 standard subfolders ──
    const matterNodes: FolderNode[] = matters.map(matter => {
        const subNodes: FolderNode[] = STANDARD_SUBFOLDERS.map(sub => ({
            id: `matter:${matter.id}:${sub.key}`,
            kind: 'subfolder' as FolderKind,
            label: sub.label,
            matter,
            subKey: sub.key,
            docs: [] as Document[],
            totalDocs: 0,
            children: [],
        }));
        return {
            id: `matter:${matter.id}`,
            kind: 'matter' as FolderKind,
            label: matterFolderLabel(matter),
            matter,
            suitNumber: matter.suitNumber || matter.referenceNumber || undefined,
            docs: [],
            totalDocs: 0,
            lastModified: undefined,
            children: subNodes,
        };
    });
    const matterById = new Map(matterNodes.map(n => [n.matter!.id, n]));

    // ── Custom folders (root-level) ──
    const customNodes: FolderNode[] = customFolders
        .filter(f => !f.parentId || !customFolders.some(p => p.id === f.parentId))
        .map(f => ({
            id: `custom:${f.id}`,
            kind: 'custom' as FolderKind,
            label: f.name,
            customFolder: f,
            docs: [] as Document[],
            totalDocs: 0,
            children: [] as FolderNode[],
        }));
    const customById = new Map(customNodes.map(n => [n.customFolder!.id, n]));

    // ── File every document ──
    for (const doc of documents) {
        const target = (() => {
            const folderHit = doc.customFolderId ? customById.get(doc.customFolderId) : undefined;
            if (folderHit) return folderHit;
            const matter = resolveDocumentMatter(doc, matters);
            if (matter) {
                const node = matterById.get(matter.id);
                if (node) {
                    const sub = routeDocumentToSubfolder(doc, categoryName(doc.categoryId));
                    return node.children.find(c => c.subKey === sub) || node;
                }
            }
            return general;
        })();
        target.docs.push(doc);
    }

    // ── Roll counts/timestamps up ──
    const stamp = (node: FolderNode): { count: number; last?: string } => {
        let count = node.docs.length;
        let last: string | undefined = node.lastModified;
        const docDates = node.docs.map(d => d.dateFiled).filter(Boolean) as string[];
        if (docDates.length) {
            const newest = docDates.sort().pop()!;
            last = (!last || newest > last) ? newest : last;
        }
        for (const child of node.children) {
            const r = stamp(child);
            count += r.count;
            if (r.last && (!last || r.last > last)) last = r.last;
        }
        node.totalDocs = count;
        node.lastModified = last;
        return { count, last };
    };
    stamp(general);
    matterNodes.forEach(stamp);
    customNodes.forEach(stamp);
    root.totalDocs = general.totalDocs + matterNodes.reduce((s, n) => s + n.totalDocs, 0) + customNodes.reduce((s, n) => s + n.totalDocs, 0);

    root.children = [...matterNodes, general, ...customNodes];
    return root;
}

/** Flat id → node map (for breadcrumb / direct navigation). */
export function flattenTree(root: FolderNode): Map<string, FolderNode> {
    const map = new Map<string, FolderNode>();
    const walk = (node: FolderNode) => {
        map.set(node.id, node);
        node.children.forEach(walk);
    };
    walk(root);
    return map;
}

/** Breadcrumb segment list for a path (root excluded — the caller renders
 *  its own root label). Returns nodes in walk order. */
export function breadcrumbNodes(root: FolderNode, path: string[]): FolderNode[] {
    const flat = flattenTree(root);
    return path.map(id => flat.get(id)).filter((n): n is FolderNode => !!n);
}

// ─── Search ───────────────────────────────────────────────────────────────

export interface SearchHit {
    doc: Document;
    /** Where the match came from — surfaced so the caller can show why. */
    field: 'title' | 'matter' | 'suit' | 'category' | 'folder';
    matterId?: string;
}

/** Scope: match documents by title, matter label, suit number, or category
 *  name. When `node` is provided only that subtree is searched (folder
 *  scope); otherwise the whole tree (all-documents scope). Folder labels
 *  (e.g. a party name on a matter folder) match via the matter label. */
export function searchDocuments(
    root: FolderNode,
    query: string,
    node?: FolderNode,
    categories?: { id: string; name: string }[]
): SearchHit[] {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const catName = (id?: string) => {
        if (!id || !categories) return undefined;
        return categories.find(c => c.id === id)?.name.toLowerCase();
    };

    const scope: FolderNode[] = [];
    const collect = (n: FolderNode) => {
        scope.push(n);
        n.children.forEach(collect);
    };
    collect(node || root);

    const hits: SearchHit[] = [];
    const seen = new Set<string>();
    for (const folder of scope) {
        // Searchable folder identity: label, [Party] — [Type], suit number
        // and reference number — taken from the folder itself OR the matter
        // it belongs to (subfolder nodes carry `matter` but no suitNumber).
        const labels = [
            folder.label.toLowerCase(),
            folder.matter ? matterFolderLabel(folder.matter).toLowerCase() : '',
            (folder.suitNumber || folder.matter?.suitNumber || folder.matter?.referenceNumber || '')?.toString().toLowerCase(),
        ].filter(Boolean);
        const folderMatches = labels.some(l => l.includes(q));
        for (const doc of folder.docs) {
            if (seen.has(doc.id)) continue;
            const title = (doc.title || doc.file?.name || '').toLowerCase();
            const cat = catName(doc.categoryId);
            let field: SearchHit['field'] | null = null;
            if (title.includes(q)) field = 'title';
            else if (cat && cat.includes(q)) field = 'category';
            else if (folderMatches && folder.kind !== 'root') field = 'folder';
            if (field) {
                seen.add(doc.id);
                hits.push({ doc, field, matterId: folder.matter?.id });
            }
        }
    }
    return hits;
}

/** Matter folders whose label/suit matches the query (for "search across
 *  all documents" showing matching folders, Drive-style). */
export function searchFolders(root: FolderNode, query: string): FolderNode[] {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return root.children.filter(n => {
        if (n.kind === 'root') return false;
        const hay = [n.label.toLowerCase(), n.suitNumber?.toLowerCase() || ''];
        return hay.some(h => h.includes(q));
    });
}
