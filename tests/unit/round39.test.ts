/**
 * round39.test.ts — Documents → Google Drive-style file manager (2026-12-01).
 *
 * Owner spec: auto-generated matter folders `[Party Name] — [Matter Type]`
 * with suit-number/count/last-modified pills, five standard subfolders
 * (01 Pleadings… 05 Drafts), a General / Unassigned folder, custom folders,
 * auto-labeling `[Party] - [DocType] - [YYYY-MM-DD]`, scoped search, and —
 * critically — ZERO-LOSS backward compatibility: every existing document
 * must land somewhere on first paint with no migration step.
 *
 * These tests pin the tree-building and routing invariants that the whole
 * UX stands on (src/utils/documentFolderTree.ts).
 */
import { describe, it, expect } from 'vitest';
import {
    buildFolderTree, flattenTree, breadcrumbNodes, routeDocumentToSubfolder,
    autoLabelDocumentTitle, isUntitledTitle, searchDocuments, searchFolders,
    mapSubfolderToCategoryId, matterFolderLabel, matterTypeLabel,
    resolveDocumentMatter, STANDARD_SUBFOLDERS,
} from '../../src/utils/documentFolderTree';
import { Document, Matter, MatterType, MatterStatus, BillingModel } from '../../src/types';

// ─── Fixtures ────────────────────────────────────────────────────────────────

const matter = (over: Partial<Matter> = {}): Matter => ({
    id: 'm1',
    firmId: 'f1',
    referenceNumber: 'PP-0001',
    suitNumber: 'LSD/54321/2026',
    title: 'Chinedu & Sons',
    type: MatterType.CivilLitigation,
    clientId: 'c1',
    court: 'Lagos State High Court',
    judicialDivision: 'Ikeja',
    stage: 'Pleadings',
    stageLastUpdated: '2026-11-01',
    createdAt: '2026-10-01',
    hourlyRate: 0,
    billingModel: BillingModel.FixedFee,
    status: MatterStatus.Active,
    assignedUsers: ['u1'],
    ...over,
});

const doc = (over: Partial<Document> = {}): Document => ({
    id: 'd1',
    firmId: 'f1',
    title: 'Statement of Claim',
    categoryId: 'doc_pleadings',
    dateFiled: '2026-11-20',
    assignedUsers: ['u1'],
    ...over,
});

const CATS = [
    { id: 'doc_pleadings', name: 'Pleadings' },
    { id: 'doc_corresp', name: 'Correspondence' },
    { id: 'doc_evidence', name: 'Evidence' },
    { id: 'doc_agreements', name: 'Agreements' },
    { id: 'cat_clients', name: 'Client Documents' },
];

const build = (documents: Document[], matters: Matter[], customFolders: any[] = [], categories = CATS) =>
    buildFolderTree({ documents, matters, customFolders, categories });

const findNode = (root: any, id: string) => flattenTree(root).get(id);

// ─── Folder architecture & auto-labeling ────────────────────────────────────

describe('Round 39 — folder architecture', () => {
    it('auto-generates one [Party] — [Matter Type] folder per matter, with suit number + counts + last-modified', () => {
        const m = matter();
        const d1 = doc({ id: 'd1', matterId: 'm1', dateFiled: '2026-11-20' });
        const d2 = doc({ id: 'd2', title: 'Writ of Summons', matterId: 'm1', dateFiled: '2026-11-25' });
        const tree = build([d1, d2], [m]);

        const node = findNode(tree, 'matter:m1');
        expect(node).toBeTruthy();
        expect(node!.label).toBe('Chinedu & Sons — Civil Litigation');
        expect(node!.suitNumber).toBe('LSD/54321/2026');
        expect(node!.totalDocs).toBe(2);
        expect(node!.lastModified).toBe('2026-11-25');
        // Empty matters still get their folder (structure + drop target).
        const tree2 = build([], [m]);
        expect(findNode(tree2, 'matter:m1')!.totalDocs).toBe(0);
    });

    it('uses the sub-category as the matter type when the workflow defines one', () => {
        const m = matter({ title: 'Adesanya Properties', type: MatterType.RealEstate, subCategory: 'Tenancy & Possession' });
        expect(matterFolderLabel(m)).toBe('Adesanya Properties — Tenancy & Possession');
        expect(matterTypeLabel(m)).toBe('Tenancy & Possession');
    });

    it('always includes General / Unassigned and the five standard subfolders in every matter folder', () => {
        const tree = build([doc()], [matter()]);
        expect(findNode(tree, 'general')!.label).toBe('General / Unassigned');
        for (const sub of STANDARD_SUBFOLDERS) {
            expect(findNode(tree, `matter:m1:${sub.key}`)).toBeTruthy();
        }
        expect(STANDARD_SUBFOLDERS.map(s => s.label)).toEqual([
            '01 Pleadings & Court Processes',
            '02 Contracts & Agreements',
            '03 Correspondence & Notices',
            '04 Evidence & Exhibits',
            '05 Drafts & Working Files',
        ]);
    });

    it('shows custom user folders at the root and files documents into them by customFolderId', () => {
        const folders = [{ id: 'fA', firmId: 'f1', name: 'Templates & Precedents', parentId: null }];
        const d = doc({ id: 'd9', title: 'Tenancy template', customFolderId: 'fA' });
        const tree = build([d], [matter()], folders);
        const node = findNode(tree, 'custom:fA');
        expect(node!.label).toBe('Templates & Precedents');
        expect(node!.docs.map(x => x.id)).toEqual(['d9']);
    });
});

// ─── Auto-routing ────────────────────────────────────────────────────────────

describe('Round 39 — auto-routing into subfolders', () => {
    const m = matter();
    const route = (d: Document, catName?: string) => {
        void catName;
        const tree = build([d], [m], [], CATS);
        const node = findNode(tree, `matter:${m.id}`)!;
        // find which child holds the doc
        const holder = node.children.find(c => c.docs.some(x => x.id === d.id));
        return holder!.subKey;
    };

    it('routes by category name: Pleadings→01, Agreements→02, Correspondence→03, Evidence→04', () => {
        expect(route(doc({ matterId: 'm1' }))).toBe('pleadings');
        expect(route(doc({ matterId: 'm1', categoryId: 'doc_agreements' }))).toBe('contracts');
        expect(route(doc({ matterId: 'm1', categoryId: 'doc_corresp' }))).toBe('correspondence');
        expect(route(doc({ matterId: 'm1', categoryId: 'doc_evidence' }))).toBe('evidence');
    });

    it('isCourtProcess always wins → 01 Pleadings & Court Processes', () => {
        expect(route(doc({ matterId: 'm1', categoryId: 'cat_clients', isCourtProcess: true, litigationStatus: 'draft' }))).toBe('pleadings');
        expect(routeDocumentToSubfolder(doc({ categoryId: 'doc_evidence', isCourtProcess: true }), 'Evidence')).toBe('pleadings');
    });

    it('falls back to title keywords when the category is generic (legacy Client Documents)', () => {
        expect(route(doc({ matterId: 'm1', title: 'Tenancy Agreement.pdf', categoryId: 'cat_clients' }))).toBe('contracts');
        expect(route(doc({ matterId: 'm1', title: 'Demand Letter re arrears', categoryId: 'cat_clients' }))).toBe('correspondence');
    });

    it('unmatched categories land in the 05 catch-all — nothing is ever dropped', () => {
        expect(route(doc({ matterId: 'm1', title: 'Tax computation sheet', categoryId: 'cat_clients' }))).toBe('drafts');
        expect(routeDocumentToSubfolder(doc({ title: 'X' }), 'Client Documents')).toBe('drafts');
    });
});

// ─── Auto-labeling ──────────────────────────────────────────────────────────

describe('Round 39 — auto-labeling', () => {
    it('composes [Party] - [DocType] - [YYYY-MM-DD] when untitled', () => {
        expect(autoLabelDocumentTitle({ title: '', matterTitle: 'Chinedu & Sons', documentType: 'Pleadings', date: '2026-12-01T10:00:00.000Z' }))
            .toBe('Chinedu & Sons - Pleadings - 2026-12-01');
    });

    it('replaces placeholder titles but keeps real ones', () => {
        expect(isUntitledTitle('Untitled Document')).toBe(true);
        expect(isUntitledTitle('New Document')).toBe(true);
        expect(isUntitledTitle('Matter')).toBe(true);
        expect(autoLabelDocumentTitle({ title: 'untitled document', matterTitle: 'A', documentType: 'B', date: '2026-12-01' })).toBe('A - B - 2026-12-01');
        expect(autoLabelDocumentTitle({ title: 'Real signed affidavit', matterTitle: 'A', documentType: 'B', date: '2026-12-01' })).toBeNull();
    });

    it('needs at least a party + something to compose — never a junk label', () => {
        expect(autoLabelDocumentTitle({ title: '', matterTitle: '', documentType: '', date: '2026-12-01' })).toBeNull();
        expect(autoLabelDocumentTitle({ title: '  ', matterTitle: 'Chinedu', documentType: 'Pleadings', date: '2026-12-01' })).toBe('Chinedu - Pleadings - 2026-12-01');
    });
});

// ─── Backward compatibility / migration (§3 of the spec) ────────────────────

describe('Round 39 — zero lost files (migration invariants)', () => {
    it('every existing document lands somewhere — matter folder, custom folder, or General', () => {
        const m = matter();
        const linked = doc({ id: 'a', matterId: 'm1' });
        const legacySnapshot = doc({ id: 'b', matter: { id: 'm1', title: 'Chinedu & Sons' } }); // legacy nested form
        const unlinked = doc({ id: 'c', title: 'Standalone precedent' });
        const dangling = doc({ id: 'd', title: 'Old file', matterId: 'gone' }); // matter since deleted
        const tree = build([linked, legacySnapshot, unlinked, dangling], [m]);

        const matterNode = findNode(tree, 'matter:m1')!;
        expect(matterNode.totalDocs).toBe(2); // linked + legacySnapshot
        const general = findNode(tree, 'general')!;
        expect(general.docs.map(d => d.id).sort()).toEqual(['c', 'd']);
        expect(tree.totalDocs).toBe(4); // nobody vanishes
    });

    it('resolveDocumentMatter handles matterId, legacy snapshot and dangling ids', () => {
        const m = matter();
        expect(resolveDocumentMatter(doc({ matterId: 'm1' }), [m])!.id).toBe('m1');
        expect(resolveDocumentMatter(doc({ matter: { id: 'm1', title: 'x' } }), [m])!.id).toBe('m1');
        expect(resolveDocumentMatter(doc({ matterId: 'nope' }), [m])).toBeNull();
        expect(resolveDocumentMatter(doc({}), [m])).toBeNull();
    });
});

// ─── Search ─────────────────────────────────────────────────────────────────

describe('Round 39 — scoped search', () => {
    const m = matter();
    const m2 = matter({ id: 'm2', title: 'TechNova Ltd', suitNumber: 'FHC/L/999/2026', type: MatterType.CorporateCommercial });
    const d1 = doc({ id: 'a', title: 'Statement of Claim', matterId: 'm1', categoryId: 'doc_pleadings' });
    const d2 = doc({ id: 'b', title: 'CAC Form 1.1', matterId: 'm2', categoryId: 'cat_clients' });
    const d3 = doc({ id: 'c', title: 'Lease Agreement (draft)', matterId: 'm2', categoryId: 'doc_agreements' });
    const tree = build([d1, d2, d3], [m, m2]);

    it('matches by title, party/matter label, suit number and category name', () => {
        expect(searchDocuments(tree, 'statement of claim').map(h => h.doc.id)).toEqual(['a']);
        expect(searchDocuments(tree, 'technova').map(h => h.doc.id)).toEqual(['b', 'c']); // folder match
        expect(searchDocuments(tree, 'LSD/54321').map(h => h.doc.id)).toEqual(['a']);
        // "agreements" hits BOTH files filed under the 02 Contracts & Agreements
        // subfolder of TechNova (CAC Form routed by its "CAC" title keyword)
        // and the one matching by its category — Drive-style folder matching.
        expect(searchDocuments(tree, 'agreements', undefined, CATS).map(h => h.doc.id)).toEqual(['b', 'c']);
        expect(searchDocuments(tree, 'pleadings', undefined, CATS).map(h => h.doc.id)).toEqual(['a']);
    });

    it('folder scope narrows the result set to the subtree', () => {
        const m2Node = findNode(tree, 'matter:m2')!;
        expect(searchDocuments(tree, 'claim', m2Node).length).toBe(0);
        const m1Node = findNode(tree, 'matter:m1')!;
        expect(searchDocuments(tree, 'claim', m1Node).map(h => h.doc.id)).toEqual(['a']);
    });

    it('searchFolders surfaces matching matter folders for the Drive-style "matching folders" section', () => {
        expect(searchFolders(tree, 'technova').map(n => n.id)).toEqual(['matter:m2']);
        expect(searchFolders(tree, 'LSD/54321').map(n => n.id)).toEqual(['matter:m1']);
        expect(searchFolders(tree, 'zzz')).toEqual([]);
    });
});

// ─── Move-target mapping & breadcrumb navigation ─────────────────────────────

describe('Round 39 — move mapping & navigation', () => {
    it('mapSubfolderToCategoryId picks the firm category that files into the subfolder', () => {
        expect(mapSubfolderToCategoryId('pleadings', CATS)).toBe('doc_pleadings');
        expect(mapSubfolderToCategoryId('contracts', CATS)).toBe('doc_agreements');
        expect(mapSubfolderToCategoryId('correspondence', CATS)).toBe('doc_corresp');
        expect(mapSubfolderToCategoryId('evidence', CATS)).toBe('doc_evidence');
        expect(mapSubfolderToCategoryId('drafts', CATS)).toBeUndefined();
    });

    it('flattenTree + breadcrumbNodes resolve the clickable path segments', () => {
        const tree = build([doc({ matterId: 'm1' })], [matter()]);
        const path = ['matter:m1', 'matter:m1:pleadings'];
        const crumbs = breadcrumbNodes(tree, path);
        expect(crumbs.map(c => c.label)).toEqual([
            'Chinedu & Sons — Civil Litigation',
            '01 Pleadings & Court Processes',
        ]);
        // A stale path segment (folder list changed mid-session) resolves to
        // nothing instead of crashing.
        expect(breadcrumbNodes(tree, ['matter:zzz', 'matter:m1:contracts']).map(c => c.label))
            .toEqual(['02 Contracts & Agreements']);
    });
});
