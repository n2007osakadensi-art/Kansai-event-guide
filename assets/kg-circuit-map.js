/**
 * 関西イベントガイド: フェス・サーキット会場マップモジュール（完全無料版）
 * - 地図表示: Leaflet 1.9.4 + ArcGIS World_Street_Map（APIキー・課金不要）
 * - 経路案内: Googleマップ 公式URLスキーム（https://www.google.com/maps/dir/?api=1...）
 *
 * 使い方（index.html から呼び出す）:
 *   1) &lt;head&gt; に Leaflet CSS/JS を追加:
 *      <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
 *      <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
 *   2) 本ファイルを読み込み、詳細モーダルや回しプラン画面で呼ぶ:
 *      KGCircuitMap.mount(document.getElementById('circuit-map-box'), {
 *        event: currentEvent,          // events + events_details 結合済みオブジェクト
 *        venuesMap: globalVenuesMap,   // venues タブの { [name]: jsonObj }
 *        routeStages: myRouteStages    // 任意: 回しプランで選択中の会場名配列（順路ポリライン表示用）
 *      });
 */
(function (global) {
  'use strict';

  var PALETTE = ['#e11d48', '#2563eb', '#ea580c', '#7c3aed', '#059669', '#0891b2', '#d97706', '#0f172a', '#db2777', '#4f46e5'];
  var TILE_URL = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}';
  var activeInstances = new WeakMap();

  function escHtml(s) {
    return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function buildAliasIndex(venuesMap) {
    var index = {};
    Object.keys(venuesMap || {}).forEach(function (key) {
      var v = venuesMap[key];
      if (!v) return;
      index[key] = v;
      if (v.n) index[String(v.n).trim()] = v;
      if (Array.isArray(v.al)) {
        v.al.forEach(function (alias) {
          var a = String(alias || '').trim();
          if (a && !index[a]) index[a] = v;
        });
      }
    });
    return index;
  }

  function resolveEventVenues(ev, venuesMap) {
    var aliasIdx = buildAliasIndex(venuesMap);
    var rawList = [];
    if (ev && ev.venues) {
      if (Array.isArray(ev.venues)) rawList = ev.venues;
      else if (typeof ev.venues === 'string') {
        try { rawList = JSON.parse(ev.venues); } catch (e) { rawList = []; }
      }
    }
    if ((!rawList || !rawList.length) && ev && ev.venue) {
      rawList = String(ev.venue).split(/[／\/・]/).map(function (x) { return x.trim(); }).filter(Boolean);
    }
    var concurrentSet = {};
    var concList = (ev && Array.isArray(ev._concurrentVenues)) ? ev._concurrentVenues : [];
    concList.forEach(function (cn) {
      var s = String(cn || '').trim();
      if (s && rawList.indexOf(s) < 0) {
        rawList.push(s);
        concurrentSet[s] = true;
      }
    });

    var resolved = [];
    var seenCoord = {};
    (rawList || []).forEach(function (rawName, i) {
      var label = String(rawName || '').trim();
      if (!label) return;
      var stripped = label.replace(/（[^（）]+）\s*$/, '').trim();
      var prof = aliasIdx[label] || aliasIdx[stripped] || null;
      var lat = prof && prof.lt != null ? Number(prof.lt) : NaN;
      var lng = prof && prof.lg != null ? Number(prof.lg) : NaN;
      var hasCoord = !isNaN(lat) && !isNaN(lng);
      var dispLat = lat, dispLng = lng;
      if (hasCoord) {
        var ck = lat.toFixed(5) + ',' + lng.toFixed(5);
        var dupCount = seenCoord[ck] || 0;
        seenCoord[ck] = dupCount + 1;
        if (dupCount > 0) {
          var angle = (dupCount * 120) * Math.PI / 180;
          dispLat = lat + Math.sin(angle) * 0.00024;
          dispLng = lng + Math.cos(angle) * 0.00028;
        }
      }
      var profKey = '';
      if (prof) {
        for (var kk in (venuesMap || {})) {
          if (venuesMap[kk] === prof) { profKey = kk; break; }
        }
      }
      resolved.push({
        id: 'v_' + i,
        rawName: label,
        key: profKey,
        hasProf: !!prof,
        name: (prof && prof.n) ? prof.n : stripped,
        address: (prof && prof.ad) ? prof.ad : '',
        access: (prof && prof.ac) ? prof.ac : '',
        capacity: (prof && prof.cp) ? prof.cp : '',
        web: (prof && prof.ws) ? prof.ws : '',
        lat: dispLat,
        lng: dispLng,
        realLat: lat,
        realLng: lng,
        hasCoord: hasCoord,
        color: PALETTE[i % PALETTE.length],
        isConcurrent: !!concurrentSet[label],
        badge: concurrentSet[label] ? '別' : String(i + 1)
      });
    });
    return resolved;
  }

  function gmapPlaceUrl(v) {
    if (v.hasCoord) return 'https://www.google.com/maps/search/?api=1&query=' + v.realLat + ',' + v.realLng;
    return 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(v.address || v.name);
  }

  function gmapDirUrl(fromV, toV) {
    var dest = toV.hasCoord ? (toV.realLat + ',' + toV.realLng) : encodeURIComponent(toV.address || toV.name);
    if (!fromV) return 'https://www.google.com/maps/dir/?api=1&destination=' + dest + '&travelmode=walking';
    var orig = fromV.hasCoord ? (fromV.realLat + ',' + fromV.realLng) : encodeURIComponent(fromV.address || fromV.name);
    return 'https://www.google.com/maps/dir/?api=1&origin=' + orig + '&destination=' + dest + '&travelmode=walking';
  }

  function haversineMeters(a, b) {
    if (!a.hasCoord || !b.hasCoord) return null;
    var la1 = a.realLat * Math.PI / 180;
    var la2 = b.realLat * Math.PI / 180;
    var dLat = la2 - la1;
    var dLng = (b.realLng - a.realLng) * Math.PI / 180;
    var h = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(la1) * Math.cos(la2) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return Math.round(2 * 6371000 * Math.asin(Math.sqrt(h)));
  }

  function unmount(container) {
    var prev = activeInstances.get(container);
    if (prev && prev.map) {
      try { prev.map.remove(); } catch (e) {}
    }
    activeInstances.delete(container);
  }

  function mount(container, opts) {
    if (!container) return;
    unmount(container);

    var venues = resolveEventVenues(opts && opts.event, opts && opts.venuesMap);
    var coordVenues = venues.filter(function (v) { return v.hasCoord; });
    if (!venues.length) {
      container.innerHTML = '';
      return;
    }

    var mapId = 'kg-cmap-' + Math.random().toString(36).slice(2, 9);
    var useEmbed = !(coordVenues.length && typeof global.L !== 'undefined');
    container.innerHTML =
      '<div class="kg-cmap-wrap" style="border:1px solid #e2e8f0;border-radius:14px;overflow:hidden;background:#fff;">' +
        (!useEmbed
          ? '<div id="' + mapId + '" style="height:280px;width:100%;z-index:1;"></div>'
          : '<div class="kg-cmap-embed" style="height:280px;width:100%;background:#f1f5f9;"></div>') +
        '<div class="kg-cmap-chips" style="display:flex;flex-wrap:wrap;gap:6px;padding:10px;border-top:1px solid #f1f5f9;background:#f8fafc;"></div>' +
        '<div class="kg-cmap-detail" style="padding:12px;border-top:1px solid #f1f5f9;font-size:13px;"></div>' +
      '</div>';

    var selected = venues[0];
    var hubName = (opts && opts.hubVenue) ? String(opts.hubVenue).trim() : '';
    /* 拠点が指定されたときだけ拠点として扱う。未指定なら先頭会場を拠点とみなさず、
       「拠点」「リストバンド引換・拠点会場」の表示も、拠点起点の徒歩表示も出さない */
    var hubVenue = hubName
      ? (venues.find(function (v) { return v.name === hubName || v.rawName.indexOf(hubName) >= 0; }) || null)
      : null;
    var map = null;
    var markerLayer = null;
    var routeLayer = null;

    if (coordVenues.length && typeof global.L !== 'undefined') {
      map = global.L.map(mapId, { zoomControl: true }).setView([coordVenues[0].lat, coordVenues[0].lng], 16);
      global.L.tileLayer(TILE_URL, {
        attribution: 'Tiles &copy; Esri',
        maxZoom: 19
      }).addTo(map);
      markerLayer = global.L.layerGroup().addTo(map);
      routeLayer = global.L.layerGroup().addTo(map);
      var bounds = coordVenues.map(function (v) { return [v.lat, v.lng]; });
      if (bounds.length === 1) map.setView(bounds[0], 17);
      else map.fitBounds(bounds, { padding: [28, 28], maxZoom: 17 });
      setTimeout(function () { try { map.invalidateSize(); } catch (e) {} }, 150);
    }

    function embedQueryOf(v) {
      if (v.hasCoord) return v.realLat + ',' + v.realLng;
      if (v.address) return v.address;
      var m = String(v.rawName || '').match(/（([^（）]+)）\s*$/);
      return (v.name || '') + (m ? ' ' + m[1] : '');
    }
    function render() {
      var embedEl = container.querySelector('.kg-cmap-embed');
      if (embedEl && useEmbed) {
        var q = embedQueryOf(selected);
        if (embedEl.getAttribute('data-q') !== q) {
          embedEl.setAttribute('data-q', q);
          embedEl.innerHTML = '<iframe title="地図" src="https://maps.google.com/maps?q=' + encodeURIComponent(q) + '&z=16&output=embed" style="width:100%;height:100%;border:0;display:block" loading="lazy"></iframe>';
        }
      }
      var chipsEl = container.querySelector('.kg-cmap-chips');
      chipsEl.innerHTML = venues.map(function (v) {
        var active = v.id === selected.id;
        var isHub = hubVenue && v.id === hubVenue.id;
        var dist = (!isHub && hubVenue) ? haversineMeters(hubVenue, v) : 0;
        var wMin = dist ? Math.max(1, Math.round((dist * 1.25) / 80)) : 0;
        var wTag = isHub ? '拠点' : ((v.isConcurrent ? '同時開催・' : '') + (wMin ? ('徒歩' + wMin + '分') : ''));
        return '<button type="button" data-vid="' + v.id + '" style="display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border-radius:9999px;font-size:12px;font-weight:600;border:1px solid ' + (active ? '#0f172a' : '#cbd5e1') + ';background:' + (active ? '#0f172a' : '#fff') + ';color:' + (active ? '#fff' : '#334155') + ';cursor:pointer;">' +
          '<span style="width:9px;height:9px;border-radius:9999px;background:' + v.color + ';display:inline-block;"></span>' +
          '<span>' + escHtml(v.badge + '. ' + v.name) + '</span>' +
          (wTag ? '<span style="font-size:10px;padding:1px 6px;border-radius:9999px;background:' + (active ? 'rgba(255,255,255,0.2)' : (isHub ? '#ffe4e6' : '#f1f5f9')) + ';color:' + (active ? '#fff' : (isHub ? '#be123c' : '#475569')) + ';">' + escHtml(wTag) + '</span>' : '') +
        '</button>';
      }).join('');

      chipsEl.querySelectorAll('button[data-vid]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var hit = venues.find(function (x) { return x.id === btn.getAttribute('data-vid'); });
          if (hit) {
            selected = hit;
            if (map && hit.hasCoord) map.panTo([hit.lat, hit.lng]);
            render();
          }
        });
      });

      if (markerLayer) {
        markerLayer.clearLayers();
        coordVenues.forEach(function (v) {
          var isSel = v.id === selected.id;
          var size = isSel ? 34 : 28;
          var icon = global.L.divIcon({
            className: '',
            html: '<div style="width:' + size + 'px;height:' + size + 'px;border-radius:9999px;background:' + v.color + ';color:#fff;font-weight:700;font-size:12px;display:flex;align-items:center;justify-content:center;border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,0.35);">' + escHtml(v.badge) + '</div>',
            iconSize: [size, size],
            iconAnchor: [size / 2, size / 2]
          });
          var mk = global.L.marker([v.lat, v.lng], { icon: icon }).addTo(markerLayer);
          mk.bindTooltip(v.name, { direction: 'top', offset: [0, -12] });
          mk.on('click', function () {
            selected = v;
            render();
          });
        });
      }

      if (routeLayer && opts && Array.isArray(opts.routeStages) && opts.routeStages.length >= 2) {
        routeLayer.clearLayers();
        var pts = [];
        opts.routeStages.forEach(function (stName) {
          var s = String(stName || '').trim();
          var hit = coordVenues.find(function (v) {
            return v.name === s || v.rawName.indexOf(s) >= 0 || s.indexOf(v.name) >= 0;
          });
          if (hit) pts.push([hit.lat, hit.lng]);
        });
        if (pts.length >= 2) {
          global.L.polyline(pts, { color: '#e11d48', weight: 3.5, opacity: 0.85, dashArray: '6, 6' }).addTo(routeLayer);
        }
      }

      var detEl = container.querySelector('.kg-cmap-detail');
      var isSelHub = hubVenue && selected.id === hubVenue.id;
      var selDist = (!isSelHub && hubVenue) ? haversineMeters(hubVenue, selected) : 0;
      var selWalk = selDist ? Math.max(1, Math.round((selDist * 1.25) / 80)) : 0;
      detEl.innerHTML =
        '<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;margin-bottom:6px;">' +
          '<div>' +
            '<div style="font-weight:700;font-size:14px;color:#0f172a;">' + escHtml(selected.name) + '</div>' +
            (isSelHub
              ? '<div style="font-size:11px;font-weight:700;color:#be123c;margin-top:2px;">リストバンド引換・拠点会場</div>'
              : (selWalk ? '<div style="font-size:11px;font-weight:700;color:#be123c;margin-top:2px;">' + escHtml(hubVenue.name) + 'から徒歩約' + selWalk + '分（直線約' + selDist + 'm）</div>' : '')) +
          '</div>' +
          ((selected.hasProf && opts && typeof opts.onVenueOpen === 'function')
            ? '<button type="button" class="kg-cmap-venue-open" style="font-size:12px;color:#e11d48;font-weight:600;background:none;border:none;cursor:pointer;white-space:nowrap;padding:0;">会場ページ ›</button>'
            : (selected.web ? '<a href="' + escHtml(selected.web) + '" target="_blank" rel="noopener noreferrer" style="font-size:12px;color:#e11d48;font-weight:600;text-decoration:none;white-space:nowrap;">公式 ↗</a>' : '')) +
        '</div>' +
        (selected.address ? '<div style="font-size:12px;color:#475569;margin-bottom:3px;">住所: ' + escHtml(selected.address) + '</div>' : '') +
        (selected.access ? '<div style="font-size:12px;color:#475569;margin-bottom:8px;">アクセス: ' + escHtml(selected.access) + '</div>' : '') +
        '<div style="display:flex;flex-wrap:wrap;gap:8px;">' +
          '<a href="' + escHtml(gmapPlaceUrl(selected)) + '" target="_blank" rel="noopener noreferrer" style="flex:1;min-width:120px;text-align:center;padding:8px 10px;border-radius:10px;background:#2563eb;color:#fff;font-size:12px;font-weight:700;text-decoration:none;">Googleマップで開く ↗</a>' +
          '<a href="' + escHtml(gmapDirUrl(null, selected)) + '" target="_blank" rel="noopener noreferrer" style="flex:1;min-width:120px;text-align:center;padding:8px 10px;border-radius:10px;background:#059669;color:#fff;font-size:12px;font-weight:700;text-decoration:none;">現在地から徒歩ルート ↗</a>' +
          (!isSelHub && hubVenue ? '<a href="' + escHtml(gmapDirUrl(hubVenue, selected)) + '" target="_blank" rel="noopener noreferrer" style="flex:1;min-width:140px;text-align:center;padding:8px 10px;border-radius:10px;background:#e11d48;color:#fff;font-size:12px;font-weight:700;text-decoration:none;">' + escHtml(hubVenue.name) + 'から徒歩 ↗</a>' : '') +
        '</div>';
      var vob = detEl.querySelector('.kg-cmap-venue-open');
      if (vob) {
        vob.addEventListener('click', function () {
          if (opts && typeof opts.onVenueOpen === 'function') opts.onVenueOpen(selected.key || selected.rawName);
        });
      }
    }

    render();
    activeInstances.set(container, { map: map, unmount: function () { unmount(container); } });
  }

  global.KGCircuitMap = {
    mount: mount,
    unmount: unmount,
    resolveEventVenues: resolveEventVenues,
    haversineMeters: haversineMeters,
    gmapDirUrl: gmapDirUrl
  };
})(window);
