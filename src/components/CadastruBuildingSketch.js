"use client";

import { sketch as SKETCH } from "../theme/runtime.mjs";
import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { MercatorCoordinate } from "maplibre-gl";

const LAYER_ID = "cadastru-selected-block-3d";

function outlinePath(path, ring) {
  path.moveTo(ring[0][0], ring[0][1]);
  for (const [east, north] of ring.slice(1)) path.lineTo(east, north);
  path.closePath();
  return path;
}

function footprintShapes(polygons) {
  return polygons.map(([outline, ...holes]) => {
    const shape = outlinePath(new THREE.Shape(), outline);
    shape.holes = holes.map((ring) => outlinePath(new THREE.Path(), ring));
    return shape;
  });
}

function frontWall(polygons, bearing) {
  const angle = THREE.MathUtils.degToRad(bearing);
  const viewX = -Math.sin(angle);
  const viewZ = Math.cos(angle);
  let wall = null;
  let bestWidth = 0;
  for (const [outline] of polygons) {
    const clockwise = THREE.ShapeUtils.isClockWise(outline.map(([east, north]) => new THREE.Vector2(east, north)));
    for (let index = 1; index < outline.length; index += 1) {
      const [east, north] = outline[index - 1];
      const [nextEast, nextNorth] = outline[index];
      const dx = nextEast - east;
      const dy = nextNorth - north;
      const length = Math.hypot(dx, dy);
      if (length < 1) continue;
      // The extruded footprint maps east to X and north to -Z.
      const normal = new THREE.Vector3(dy, 0, dx).multiplyScalar((clockwise ? -1 : 1) / length);
      const projectedWidth = length * (normal.x * viewX + normal.z * viewZ);
      if (projectedWidth <= bestWidth) continue;
      bestWidth = projectedWidth;
      const middle = new THREE.Vector3((east + nextEast) / 2, 0, -(north + nextNorth) / 2);
      wall = { middle, normal, length };
    }
  }

  return wall;
}

function floorLabelMaterial(text) {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context) return null;
  const font = SKETCH.labelFont;
  context.font = font;
  canvas.width = Math.ceil(context.measureText(text).width) + 28;
  canvas.height = 90;
  context.fillStyle = SKETCH.labelBackground;
  context.beginPath();
  context.roundRect(0, 0, canvas.width, canvas.height, 12);
  context.fill();
  context.font = font;
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillStyle = SKETCH.labelText;
  context.fillText(text, canvas.width / 2, canvas.height / 2);

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false });
}

export default function CadastruBuildingSketch({ map, modelInteractionRef, footprint, mapTarget, floorNumbers, selectedFloor, onSelectFloor, onSketchAvailability, formatFloorLabel, unavailableLabel }) {
  const highlight = useRef(null);
  const [failedFootprint, setFailedFootprint] = useState(null);
  const failed = failedFootprint === footprint;

  useEffect(() => {
    if (failed || !map.getStyle()) return;
    // The registry preview already contains the oriented outline in metres.
    // Align its bounds with the building's map footprint or saved center.
    const polygons = footprint.type === "Polygon" ? [footprint.coordinates] : footprint.coordinates;
    const localBounds = new THREE.Box2();
    for (const [outline] of polygons) {
      for (const [east, north] of outline) localBounds.expandByPoint(new THREE.Vector2(east, north));
    }
    let location = [mapTarget.longitude, mapTarget.latitude];
    if (mapTarget.footprint) {
      const mapPolygons = mapTarget.footprint.type === "Polygon" ? [mapTarget.footprint.coordinates] : mapTarget.footprint.coordinates;
      const mapBounds = new THREE.Box2();
      for (const [outline] of mapPolygons) {
        for (const [lon, lat] of outline) mapBounds.expandByPoint(new THREE.Vector2(lon, lat));
      }
      location = mapBounds.getCenter(new THREE.Vector2()).toArray();
    }
    const anchor = MercatorCoordinate.fromLngLat(location);
    const scale = anchor.meterInMercatorCoordinateUnits();
    const middle = localBounds.getCenter(new THREE.Vector2());
    anchor.x -= middle.x * scale;
    anchor.y += middle.y * scale;
    const previous = { center: map.getCenter(), bearing: map.getBearing(), pitch: map.getPitch(), zoom: map.getZoom() };
    const front = frontWall(polygons, previous.bearing);
    const scene = new THREE.Scene();
    const geometry = new THREE.ExtrudeGeometry(footprintShapes(polygons), { depth: 1, bevelEnabled: false });
    geometry.rotateX(-Math.PI / 2);
    geometry.computeBoundingBox();
    const { x, z } = geometry.boundingBox.getSize(new THREE.Vector3());
    const floorHeight = THREE.MathUtils.clamp(Math.hypot(x, z) / 14, 3, 7);
    geometry.scale(1, floorHeight - 0.08, 1);
    const edges = new THREE.EdgesGeometry(geometry);
    const floorFace = new THREE.MeshStandardMaterial({ color: SKETCH.floorFace, roughness: 0.85 });
    const activeFace = new THREE.MeshStandardMaterial({ color: SKETCH.activeFace, roughness: 0.85 });
    const floorEdge = new THREE.LineBasicMaterial({ color: SKETCH.floorEdge });
    const activeEdge = new THREE.LineBasicMaterial({ color: SKETCH.activeEdge });
    const labelGeometry = new THREE.PlaneGeometry();
    const labelMaterials = [];

    const levels = floorNumbers.length ? floorNumbers : [undefined];
    const floors = levels.map((number, index) => {
      const face = new THREE.Mesh(geometry, floorFace);
      const lines = new THREE.LineSegments(edges, floorEdge);
      face.userData.floor = number;
      face.position.y = index * floorHeight;
      face.add(lines);
      const material = front && Number.isInteger(number) ? floorLabelMaterial(formatFloorLabel(number)) : null;
      if (material) {
        labelMaterials.push(material);
        const aspect = material.map.image.width / material.map.image.height;
        const labelMesh = new THREE.Mesh(labelGeometry, material);
        const width = Math.min(floorHeight * 0.82 * aspect, front.length * 0.9);
        labelMesh.scale.set(width, width / aspect, 1);
        labelMesh.position.copy(front.middle).addScaledVector(front.normal, 0.03);
        labelMesh.position.y = (floorHeight - 0.08) / 2;
        labelMesh.rotation.y = Math.atan2(front.normal.x, front.normal.z);
        face.add(labelMesh);
      }
      scene.add(face);
      return { face, lines, number };
    });

    const light = new THREE.DirectionalLight(SKETCH.light, 1.4);
    light.position.set(-3, 8, 4);
    scene.add(light, new THREE.HemisphereLight(SKETCH.light, SKETCH.groundLight, 2.1));

    const camera = new THREE.Camera();
    const modelToMercator = new THREE.Matrix4().set(
      scale, 0, 0, anchor.x,
      0, 0, scale, anchor.y,
      0, scale, 0, anchor.z,
      0, 0, 0, 1,
    );
    const ray = new THREE.Raycaster();
    const near = new THREE.Vector3();
    const far = new THREE.Vector3();
    const meshes = floors.map(floor => floor.face);
    let rendered = false;
    let renderer;
    let failureFrame;
    function fail() {
      if (failureFrame !== undefined) return;
      failureFrame = requestAnimationFrame(() => setFailedFootprint(footprint));
    }

    const layer = {
      id: LAYER_ID,
      type: "custom",
      renderingMode: "3d",
      onAdd(_map, gl) {
        renderer = new THREE.WebGLRenderer({ canvas: map.getCanvas(), context: gl });
        renderer.autoClear = false;
      },
      render(gl, args) {
        if (failureFrame !== undefined || !renderer) return;
        try {
          camera.projectionMatrix.fromArray(args.defaultProjectionData.mainMatrix).multiply(modelToMercator);
          camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
          renderer.resetState();
          renderer.render(scene, camera);
          if (gl.isContextLost()) return fail();
          if (!rendered) {
            rendered = true;
            onSketchAvailability?.(footprint, true);
          }
        } catch {
          fail();
        }
      },
    };
    try {
      map.addLayer(layer);
      const mapCorner = (east, north) => new MercatorCoordinate(anchor.x + east * scale, anchor.y - north * scale).toLngLat();
      const bounds = [mapCorner(localBounds.min.x, localBounds.min.y), mapCorner(localBounds.max.x, localBounds.max.y)];
      const height = floorHeight * levels.length;
      const canvas = map.getCanvas();
      const maxZoom = Math.min(20, Math.log2(78271.5 * Math.cos(previous.center.lat * Math.PI / 180) * canvas.clientHeight * 0.45 / height));
      const view = map.cameraForBounds(bounds, { bearing: previous.bearing, padding: 40, maxZoom });
      if (view) {
        // Keep the streets around the block visible in the tilted perspective.
        map.easeTo({ ...view, zoom: view.zoom - 1, pitch: 55, offset: [0, canvas.clientHeight * 0.12], duration: 650 });
      }
    } catch {
      fail();
    }
    function pickFloor(point) {
      if (!rendered || failureFrame !== undefined) return false;
      const canvas = map.getCanvas();
      const clipX = point.x / canvas.clientWidth * 2 - 1;
      const clipY = 1 - point.y / canvas.clientHeight * 2;
      near.set(clipX, clipY, -1).applyMatrix4(camera.projectionMatrixInverse);
      far.set(clipX, clipY, 1).applyMatrix4(camera.projectionMatrixInverse);
      ray.set(near, far.sub(near).normalize());
      const hit = ray.intersectObjects(meshes, false)[0];
      if (!hit) return false;
      if (Number.isInteger(hit.object.userData.floor)) onSelectFloor(hit.object.userData.floor);
      return true;
    }
    modelInteractionRef.current = { pickFloor, restoreView: () => map.jumpTo(previous) };
    highlight.current = number => {
      for (const floor of floors) {
        const active = Number.isInteger(number) && floor.number === number;
        floor.face.material = active ? activeFace : floorFace;
        floor.lines.material = active ? activeEdge : floorEdge;
      }
      map.triggerRepaint();
    };
    map.on("webglcontextlost", fail);
    return () => {
      map.off("webglcontextlost", fail);
      cancelAnimationFrame(failureFrame);
      modelInteractionRef.current = null;
      highlight.current = null;
      onSketchAvailability?.(footprint, false);
      if (map.getLayer(LAYER_ID)) {
        map.removeLayer(LAYER_ID);
        if (failureFrame !== undefined) map.jumpTo(previous);
      }
      geometry.dispose();
      edges.dispose();
      labelGeometry.dispose();
      for (const material of labelMaterials) {
        material.map.dispose();
        material.dispose();
      }
      for (const material of [floorFace, activeFace, floorEdge, activeEdge]) material.dispose();
      renderer?.dispose();
    };
  }, [map, modelInteractionRef, footprint, mapTarget, floorNumbers, formatFloorLabel, onSelectFloor, onSketchAvailability, failed]);

  useEffect(() => {
    highlight.current?.(selectedFloor);
  }, [selectedFloor, footprint, floorNumbers, formatFloorLabel]);

  return failed ? <p className="text-sm text-gray-600">{unavailableLabel}</p> : null;
}
