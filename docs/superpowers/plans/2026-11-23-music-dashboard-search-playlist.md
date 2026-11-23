# Music Dashboard Search & Playlist Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add multi-select search results with bulk actions and playlist play/add actions.

**Architecture:** Extend MusicDashboard component state and UI; reuse existing command and playlist APIs. No backend changes.

**Tech Stack:** Next.js, React, TypeScript, Tailwind-less inline styles.

**Spec:** `docs/superpowers/specs/2026-11-23-music-dashboard-search-playlist-design.md`

## Global Constraints
- No backend changes.
- Preserve existing music/playlist features.
- Keep keyboard accessibility.

## Review Focus
- Bulk actions must not trigger when no selection.
- Playlist “Putar” must replace queue, “Tambah” must append.
- Selected state must reset after bulk action.

---

### Task 1: Add selection state to search results

**Files:**
- Modify: `dashboard/components/MusicDashboard.tsx`

**Interfaces:**
- Produces: `selectedTrackKeys: Set<string>` and helper `trackKey(track, index)`.

- [x] **Step 1: Add state**
- [x] **Step 2: Add checkbox per result row**
- [x] **Step 3: Add bulk action bar when selection non-empty**
- [x] **Step 4: Run typecheck**

### Task 2: Implement bulk actions

**Files:**
- Modify: `dashboard/components/MusicDashboard.tsx`

**Interfaces:**
- Consumes: `selectedTrackKeys`, `results`.
- Produces: `handleBulkPlay`, `handleBulkEnqueue`, `handleBulkSave`.

- [x] **Step 1: Implement bulk play (sequential play/enqueue)**
- [x] **Step 2: Implement bulk enqueue**
- [x] **Step 3: Implement bulk save to selected playlist**
- [x] **Step 4: Clear selection after action**
- [x] **Step 5: Run typecheck**

### Task 3: Playlist play/add actions

**Files:**
- Modify: `dashboard/components/MusicDashboard.tsx`

**Interfaces:**
- Consumes: `selected` playlist.
- Produces: `loadPlaylist(replace: boolean)`.

- [x] **Step 1: Split “Muat ke antrean” into “Putar playlist” and “Tambah ke antrean”**
- [x] **Step 2: Pass replace flag to play API if supported; otherwise sequential**
- [x] **Step 3: Run typecheck**

### Task 4: Verification

**Files:**
- Modify: `dashboard/components/MusicDashboard.tsx`

- [x] **Step 1: Typecheck and lint**
- [x] **Step 2: Build dashboard**
- [x] **Step 3: Commit**
