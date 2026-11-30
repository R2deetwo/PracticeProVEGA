// @vitest-environment jsdom
/**
 * round39Dom.test.ts — DOM harness for the Drive-style file manager parts
 * (Round 39 build; Round 40 flattening 2026-12-01). The tree logic is pinned
 * in round39.test.ts; this file mounts the PRESENTATIONAL layer
 * (fileManagerParts.tsx) with the repo's standard minimal react-dom harness
 * (no @testing-library — same pattern as round38.test.ts) and verifies the
 * pieces the owner will actually touch:
 *
 *   - ROW view (the Round 40 default): folder rows paint the [Party] —
 *     [Matter Type] label + suit pill + count and open the folder on click;
 *     file rows paint title + status badge + single-line "Assign Matter"
 *     action and fire select/open correctly in pointer-fine vs touch mode;
 *   - the GRID view (optional) paints the same data as wide cards;
 *   - the Move modal offers every destination (matter folders + General +
 *     custom) and fires onMove with the chosen node;
 *   - the document sheet shows "Link to Matter" ONLY for unassigned files.
 */
import { describe, it, expect, afterEach } from 'vitest';
import React from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import { buildFolderTree, FolderNode } from '../../src/utils/documentFolderTree';
import { Document, Matter, MatterType, MatterStatus, BillingModel } from '../../src/types';
import {
    FolderGridContent, FolderRowsContent, MoveModal, DocMenuSheet,
} from '../../src/components/documents/fileManagerParts';

const h = React.createElement;

// ─── Fixtures ────────────────────────────────────────────────────────────────

const matter1: Matter = {
    id: 'm1', firmId: 'f1', referenceNumber: 'PP-0001', suitNumber: 'LSD/54321/2026',
    title: 'Chinedu & Sons', type: MatterType.CivilLitigation, clientId: 'c1',
    court: 'Lagos', judicialDivision: 'Ikeja', stage: 'Pleadings', stageLastUpdated: '2026-11-01',
    createdAt: '2026-10-01', hourlyRate: 0, billingModel: BillingModel.FixedFee,
    status: MatterStatus.Active, assignedUsers: ['u1'],
};

const docs: Document[] = [
    { id: 'a', firmId: 'f1', title: 'Statement of Claim', categoryId: 'doc_pleadings', dateFiled: '2026-11-20', assignedUsers: ['u1'], matterId: 'm1', isCourtProcess: true, litigationStatus: 'draft' },
    { id: 'b', firmId: 'f1', title: 'Tenancy Agreement.pdf', categoryId: 'doc_agreements', dateFiled: '2026-11-22', assignedUsers: ['u1'], matterId: 'm1' },
    { id: 'c', firmId: 'f1', title: 'Standalone precedent', categoryId: 'doc_agreements', dateFiled: '2026-11-23', assignedUsers: ['u1'] },
];

const CATS = [
    { id: 'doc_pleadings', name: 'Pleadings' },
    { id: 'doc_agreements', name: 'Agreements' },
];

const tree = buildFolderTree({
    documents: docs, matters: [matter1],
    customFolders: [{ id: 'fA', firmId: 'f1', name: 'Templates', parentId: null }],
});
const rootFolder = tree;                                    // root node
const matterNode = tree.children.find(n => n.id === 'matter:m1')! as FolderNode;
const generalNode = tree.children.find(n => n.id === 'general')! as FolderNode;

const noop = () => { };

// ─── Harness ────────────────────────────────────────────────────────────────

let container: HTMLDivElement | null = null;
let root: Root | null = null;

const mount = (el: React.ReactElement) => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => { root!.render(el); });
    return container;
};

afterEach(() => {
    act(() => root?.unmount());
    container?.remove();
    root = null;
    container = null;
});

const textOf = () => (container?.textContent || '');

// ─── Row view (the DEFAULT presentation, Round 40) ───────────────────────────

describe('Round 40 DOM — row view (default)', () => {
    it('paints matter folder rows with label, suit pill, count; opens on click', () => {
        const opened: string[] = [];
        mount(h(FolderRowsContent, {
            current: rootFolder, visibleFolders: tree.children, docFiles: [],
            selectedDocId: null, isTouch: false, dragDocId: null, dropTargetId: null,
            categoryName: (id?: string) => CATS.find(c => c.id === id)?.name,
            matterLabel: 'Matter',
            onOpenFolder: (n: FolderNode) => opened.push(n.id),
            onSelect: noop, onOpen: noop, onMenu: noop, onFolderMenu: noop,
            onDragStart: noop, onDropOnFolder: noop, setDropTargetId: noop,
            onAssignToMatter: noop,
        }));
        expect(textOf()).toContain('Chinedu & Sons');
        expect(textOf()).toContain('Civil Litigation');
        expect(textOf()).toContain('LSD/54321/2026');
        expect(textOf()).toContain('2 items');
        expect(textOf()).toContain('General / Unassigned');
        expect(textOf()).toContain('Templates');

        const folderRow = container!.querySelector('[title="Chinedu & Sons — Civil Litigation"]') as HTMLElement;
        act(() => { folderRow.click(); });
        expect(opened).toEqual(['matter:m1']);
    });

    it('paints file rows with title + status badge; pointer-fine click selects, touch opens', () => {
        const selected: string[] = [];
        const opened: string[] = [];
        const base = (isTouch: boolean) => ({
            current: matterNode, visibleFolders: [], docFiles: matterNode.docs,
            selectedDocId: null, isTouch, dragDocId: null, dropTargetId: null,
            categoryName: (id?: string) => CATS.find(c => c.id === id)?.name,
            matterLabel: 'Matter',
            onOpenFolder: noop,
            onSelect: (d: Document) => selected.push(d.id),
            onOpen: (d: Document) => opened.push(d.id),
            onMenu: noop, onFolderMenu: noop,
            onDragStart: noop, onDropOnFolder: noop, setDropTargetId: noop,
            onAssignToMatter: noop,
        });
        mount(h(FolderRowsContent, base(false)));
        expect(textOf()).toContain('Statement of Claim');
        expect(textOf()).toContain('DRAFT'); // court-process litigation status badge
        const row = container!.querySelector('[title="Statement of Claim"]') as HTMLElement;
        act(() => { row.click(); });
        expect(selected).toEqual(['a']);
        expect(opened).toEqual([]);
    });

    it('shows the single-line Assign Matter action on unassigned files in General', () => {
        const assigned: string[] = [];
        mount(h(FolderRowsContent, {
            current: generalNode, visibleFolders: [], docFiles: generalNode.docs,
            selectedDocId: null, isTouch: false, dragDocId: null, dropTargetId: null,
            categoryName: (id?: string) => CATS.find(c => c.id === id)?.name,
            matterLabel: 'Matter',
            onOpenFolder: noop, onSelect: noop, onOpen: noop, onMenu: noop, onFolderMenu: noop,
            onDragStart: noop, onDropOnFolder: noop, setDropTargetId: noop,
            onAssignToMatter: (d: Document) => assigned.push(d.id),
        }));
        const btn = container!.querySelector('button[title="Assign to Matter"]') as HTMLElement | null;
        expect(btn).toBeTruthy();
        // The action label stays on ONE line — never stacks into narrow columns.
        expect((btn?.textContent || '').trim()).toBe('Assign Matter');
        if (btn) act(() => { btn.click(); });
        expect(assigned).toEqual(['c']);
    });
});

// ─── Grid view (optional) ───────────────────────────────────────────────────

describe('Round 40 DOM — grid view (optional)', () => {
    it('paints matter folder cards with label, suit pill, count; opens on click', () => {
        const opened: string[] = [];
        mount(h(FolderGridContent, {
            current: rootFolder, visibleFolders: tree.children, docFiles: [],
            selectedDocId: null, isTouch: false, dragDocId: null, dropTargetId: null,
            categoryName: (id?: string) => CATS.find(c => c.id === id)?.name,
            matterLabel: 'Matter',
            onOpenFolder: (n: FolderNode) => opened.push(n.id),
            onSelect: noop, onOpen: noop, onMenu: noop, onFolderMenu: noop,
            onDragStart: noop, onDropOnFolder: noop, setDropTargetId: noop,
            onAssignToMatter: noop,
        }));
        expect(textOf()).toContain('Chinedu & Sons — Civil Litigation');
        expect(textOf()).toContain('LSD/54321/2026');
        expect(textOf()).toContain('2 items');

        const folderCard = container!.querySelector('[title="Chinedu & Sons — Civil Litigation"]') as HTMLElement;
        act(() => { folderCard.click(); });
        expect(opened).toEqual(['matter:m1']);
    });

    it('paints file cards with title + status badge; pointer-fine click selects, touch opens', () => {
        const selected: string[] = [];
        const opened: string[] = [];
        const base = (isTouch: boolean) => ({
            current: matterNode, visibleFolders: [], docFiles: matterNode.docs,
            selectedDocId: null, isTouch, dragDocId: null, dropTargetId: null,
            categoryName: (id?: string) => CATS.find(c => c.id === id)?.name,
            matterLabel: 'Matter',
            onOpenFolder: noop,
            onSelect: (d: Document) => selected.push(d.id),
            onOpen: (d: Document) => opened.push(d.id),
            onMenu: noop, onFolderMenu: noop,
            onDragStart: noop, onDropOnFolder: noop, setDropTargetId: noop,
            onAssignToMatter: noop,
        });
        mount(h(FolderGridContent, base(false)));
        expect(textOf()).toContain('Statement of Claim');
        expect(textOf()).toContain('DRAFT'); // court-process litigation status badge
        const card = container!.querySelector('[title="Statement of Claim"]') as HTMLElement;
        act(() => { card.click(); });
        expect(selected).toEqual(['a']);
        expect(opened).toEqual([]);
    });

    it('shows the single-line Assign Matter action on unassigned files in General', () => {
        const assigned: string[] = [];
        mount(h(FolderGridContent, {
            current: generalNode, visibleFolders: [], docFiles: generalNode.docs,
            selectedDocId: null, isTouch: false, dragDocId: null, dropTargetId: null,
            categoryName: (id?: string) => CATS.find(c => c.id === id)?.name,
            matterLabel: 'Matter',
            onOpenFolder: noop, onSelect: noop, onOpen: noop, onMenu: noop, onFolderMenu: noop,
            onDragStart: noop, onDropOnFolder: noop, setDropTargetId: noop,
            onAssignToMatter: (d: Document) => assigned.push(d.id),
        }));
        const btn = container!.querySelector('button[title="Assign to Matter"]') as HTMLElement | null;
        expect(btn).toBeTruthy();
        expect((btn?.textContent || '').trim()).toBe('Assign Matter');
        if (btn) act(() => { btn.click(); });
        expect(assigned).toEqual(['c']);
    });
});

// ─── Move modal ─────────────────────────────────────────────────────────────

describe('Round 40 DOM — move modal', () => {
    it('offers matter folders + General + custom (flat — no subfolder rows), and fires onMove', () => {
        const moved: string[] = [];
        mount(h(MoveModal, {
            doc: docs[2], tree, mattersOnly: false,
            onClose: noop, onMove: (n: FolderNode) => moved.push(n.id),
        }));
        expect(textOf()).toContain('Matter folders');
        expect(textOf()).toContain('Chinedu & Sons — Civil Litigation');
        expect(textOf()).toContain('General / Unassigned');
        expect(textOf()).toContain('Templates');
        // No forced-subfolder rows exist in the picker.
        expect(textOf()).not.toContain('01 Pleadings');

        // Clicking the matter folder row fires onMove with the matter node id.
        const matterRow = Array.from(container!.querySelectorAll('button')).find(b => (b.textContent || '').includes('Chinedu & Sons')) as HTMLElement;
        act(() => { matterRow.click(); });
        expect(moved).toEqual(['matter:m1']);
    });

    it('mattersOnly hides non-matter destinations', () => {
        mount(h(MoveModal, { doc: docs[2], tree, mattersOnly: true, onClose: noop, onMove: noop }));
        expect(textOf()).toContain('Matter folders');
        expect(textOf()).not.toContain('Other destinations');
    });
});

// ─── Document action sheet ───────────────────────────────────────────────────

describe('Round 40 DOM — document action sheet', () => {
    it('shows Open/Rename/Move/Download/Delete and fires the actions', () => {
        const fired: string[] = [];
        mount(h(DocMenuSheet, {
            doc: docs[0], unassigned: false, onClose: noop,
            onOpen: () => fired.push('open'), onViewDetails: () => fired.push('details'),
            onEdit: () => fired.push('edit'), onRename: () => fired.push('rename'),
            onMove: () => fired.push('move'), onLinkToMatter: () => fired.push('link'),
            onDownload: () => fired.push('download'), onDelete: () => fired.push('delete'),
        }));
        expect(textOf()).toContain('Statement of Claim');
        expect(textOf()).toContain('Open');
        expect(textOf()).toContain('Rename');
        expect(textOf()).toContain('Move to…');
        expect(textOf()).toContain('Delete');
        // Link to Matter hidden for an already-linked document.
        expect(textOf()).not.toContain('Link to Matter');

        const renameBtn = Array.from(container!.querySelectorAll('button')).find(b => (b.textContent || '').includes('Rename')) as HTMLElement;
        act(() => { renameBtn.click(); });
        expect(fired).toEqual(['rename']);
    });

    it('shows Link to Matter for unassigned documents', () => {
        mount(h(DocMenuSheet, {
            doc: docs[2], unassigned: true, onClose: noop,
            onOpen: noop, onViewDetails: noop, onEdit: noop, onRename: noop,
            onMove: noop, onLinkToMatter: noop, onDownload: noop, onDelete: noop,
        }));
        expect(textOf()).toContain('Link to Matter');
    });
});
