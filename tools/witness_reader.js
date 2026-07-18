#!/usr/bin/env node
// tools/witness_reader.js — component witnesses as query-time views over a
// world-log export. Zero runtime cost to the simulation: everything here is
// derived post-hoc from the honest typed record (docs/witness-derivation.md).
//
//   node tools/witness_reader.js <export.jsonl> [--json]
//
// A witness is a connected component at event time (membership recomputed from
// the event snapshot's activeEdges). Its evidence mask:
//   - it sees an event only where changed cells touch its members,
//   - it sees a masked label ('relation_shift'), never the global detector label,
//   - it never sees the observer-intervention cause, control-change history,
//     or the operator's row (capture/escape are invisible to components),
//   - its attribution runs on visible evidence only: member motion since its
//     previous sighting → 'point motion'; otherwise 'unknown/mixed'.
//
// The divergence between these views and the world-log's attribution is the
// mechanically-derived material (testable column); any religious reading of it
// is authored interpretation (illustrative column — see README fencing table).

'use strict';

var isNode = typeof window === 'undefined';
if (isNode) {
  require('../js/relations.js');
}
var EWref = isNode ? global.EW : window.EW;

function readExport(text) {
  var lines = text.split('\n').filter(function (l) { return l.trim().length; });
  var meta = null;
  var events = [];
  lines.forEach(function (line) {
    var rec = JSON.parse(line);
    if (rec.type === 'metadata') meta = rec;
    else if (rec.type === 'event') events.push(rec);
  });
  return { meta: meta, events: events };
}

function adjacencyFromActiveEdges(n, activeEdges) {
  return EWref.relations.adjacencyFromEdges(n, activeEdges);
}

function witnessKey(members) {
  return members.slice().sort(function (a, b) { return a - b; }).join(',');
}

function membersMoved(event, prevEvent, members, eps) {
  if (!prevEvent) return false;
  var a = event.snapshot && event.snapshot.points;
  var b = prevEvent.snapshot && prevEvent.snapshot.points;
  if (!a || !b || a.length !== b.length) return false;   // index space shifted → can't tell
  for (var m = 0; m < members.length; m++) {
    var i = members[m];
    if (!a[i] || !b[i]) continue;
    for (var k = 0; k < a[i].length; k++) {
      if (Math.abs((a[i][k] || 0) - (b[i][k] || 0)) > eps) return true;
    }
  }
  return false;
}

// Derive all witness views from a chronological event list.
function witnessViews(events) {
  var views = [];
  var EPS = 0.0005;
  for (var e = 0; e < events.length; e++) {
    var event = events[e];
    var prevEvent = e > 0 ? events[e - 1] : null;
    var cells = event.changedCells || [];
    if (!cells.length) continue;                        // nothing locally observable
    if (!event.snapshot || !event.snapshot.activeEdges) continue;
    var adj = adjacencyFromActiveEdges(event.n, event.snapshot.activeEdges);
    var comps = EWref.relations.components(adj);
    comps.forEach(function (members) {
      if (members.length < 2) return;                   // an isolated point keeps no records
      var local = cells.filter(function (c) {
        return members.indexOf(c[0]) >= 0 || members.indexOf(c[1]) >= 0;
      });
      if (!local.length) return;                        // beyond this witness's horizon
      var attribution = membersMoved(event, prevEvent, members, EPS)
        ? 'point motion'
        : 'unknown/mixed';
      views.push({
        type: 'witness_view',
        witness: witnessKey(members),
        witnessSize: members.length,
        eventId: event.id,
        time: event.time,
        label: 'relation_shift',                        // masked: no global detector label
        localChangedCells: local,
        localAttribution: attribution,
      });
    });
  }
  return views;
}

function divergenceSummary(events, views) {
  var byEvent = {};
  views.forEach(function (v) {
    (byEvent[v.eventId] = byEvent[v.eventId] || []).push(v);
  });
  var rows = [];
  events.forEach(function (event) {
    var vs = byEvent[event.id] || [];
    var worldPrimary = event.attribution ? event.attribution.primary : 'n/a';
    var witnessPrimaries = vs.map(function (v) { return v.localAttribution; });
    var diverged = witnessPrimaries.some(function (p) { return p !== worldPrimary; });
    rows.push({
      eventId: event.id,
      time: event.time,
      label: event.label,
      worldPrimary: worldPrimary,
      witnesses: vs.length,
      witnessPrimaries: witnessPrimaries,
      diverged: diverged,
    });
  });
  return rows;
}

if (isNode && require.main === module) {
  var fs = require('fs');
  var file = process.argv[2];
  if (!file) {
    console.error('usage: node tools/witness_reader.js <export.jsonl> [--json]');
    process.exit(2);
  }
  var parsed = readExport(fs.readFileSync(file, 'utf8'));
  var views = witnessViews(parsed.events);
  var rows = divergenceSummary(parsed.events, views);
  if (process.argv.indexOf('--json') >= 0) {
    console.log(JSON.stringify({ meta: parsed.meta, views: views, divergence: rows }, null, 2));
  } else {
    console.log('events: ' + parsed.events.length + '   witness views: ' + views.length + '\n');
    rows.forEach(function (r) {
      console.log('t=' + r.time + '  #' + r.eventId + '  ' + r.label +
        '\n  world says:     ' + r.worldPrimary +
        '\n  witnesses (' + r.witnesses + ') say: ' +
        (r.witnessPrimaries.length ? r.witnessPrimaries.join(', ') : '— (unseen)') +
        (r.diverged ? '   << divergence' : '') + '\n');
    });
  }
}

var api = { readExport: readExport, witnessViews: witnessViews, divergenceSummary: divergenceSummary };
if (isNode) module.exports = api;
else window.WitnessReader = api;
