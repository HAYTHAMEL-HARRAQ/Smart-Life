import React, { useRef, useMemo, useEffect, useState } from 'react';
import { Canvas, useThree, useFrame } from '@react-three/fiber';
import { OrbitControls, ContactShadows } from '@react-three/drei';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

/* ─── Procedural furniture meshes ──────────────────────────────────────────
   These stand in for GLB models. When real .glb files are available,
   swap ProceduralAsset for <GLBAsset> (see below for the loader pattern).
───────────────────────────────────────────────────────────────────────────── */

const ASSET_BUILDERS = {
  bed_double_01: (dims) => (
    <group>
      {/* Base frame */}
      <mesh position={[0, 0.15, 0]} castShadow receiveShadow>
        <boxGeometry args={[dims.width, 0.3, dims.depth]} />
        <meshStandardMaterial color="#8B6F47" roughness={0.8} />
      </mesh>
      {/* Mattress */}
      <mesh position={[0, 0.38, 0]} castShadow>
        <boxGeometry args={[dims.width - 0.05, 0.16, dims.depth - 0.05]} />
        <meshStandardMaterial color="#F5F0E8" roughness={0.9} />
      </mesh>
      {/* Headboard */}
      <mesh position={[0, 0.45, -dims.depth / 2 + 0.04]} castShadow>
        <boxGeometry args={[dims.width, 0.5, 0.08]} />
        <meshStandardMaterial color="#6B4E30" roughness={0.7} />
      </mesh>
      {/* Pillow left */}
      <mesh position={[-0.35, 0.5, -0.7]} castShadow>
        <boxGeometry args={[0.45, 0.08, 0.3]} />
        <meshStandardMaterial color="#E8E0D0" roughness={0.95} />
      </mesh>
      {/* Pillow right */}
      <mesh position={[0.35, 0.5, -0.7]} castShadow>
        <boxGeometry args={[0.45, 0.08, 0.3]} />
        <meshStandardMaterial color="#E8E0D0" roughness={0.95} />
      </mesh>
      {/* Blanket */}
      <mesh position={[0, 0.48, 0.2]} castShadow>
        <boxGeometry args={[dims.width - 0.1, 0.04, dims.depth * 0.55]} />
        <meshStandardMaterial color="#B0896D" roughness={0.9} />
      </mesh>
    </group>
  ),

  nightstand_01: (dims) => (
    <group>
      <mesh position={[0, dims.height / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[dims.width, dims.height, dims.depth]} />
        <meshStandardMaterial color="#7A5C3E" roughness={0.75} />
      </mesh>
      {/* Drawer face */}
      <mesh position={[0, dims.height * 0.4, dims.depth / 2 + 0.005]}>
        <boxGeometry args={[dims.width - 0.06, dims.height * 0.35, 0.01]} />
        <meshStandardMaterial color="#6B4E30" roughness={0.7} />
      </mesh>
      {/* Handle */}
      <mesh position={[0, dims.height * 0.4, dims.depth / 2 + 0.02]}>
        <cylinderGeometry args={[0.015, 0.015, 0.08, 8]} rotation={[0, 0, Math.PI / 2]} />
        <meshStandardMaterial color="#C0A060" metalness={0.7} roughness={0.3} />
      </mesh>
    </group>
  ),

  desk_wooden_01: (dims) => (
    <group>
      {/* Desktop surface */}
      <mesh position={[0, dims.height - 0.03, 0]} castShadow receiveShadow>
        <boxGeometry args={[dims.width, 0.06, dims.depth]} />
        <meshStandardMaterial color="#8B6F47" roughness={0.7} />
      </mesh>
      {/* Legs */}
      {[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sz], i) => (
        <mesh key={i} position={[sx * (dims.width / 2 - 0.05), dims.height / 2 - 0.03, sz * (dims.depth / 2 - 0.05)]} castShadow>
          <boxGeometry args={[0.05, dims.height - 0.06, 0.05]} />
          <meshStandardMaterial color="#6B4E30" roughness={0.8} />
        </mesh>
      ))}
    </group>
  ),

  chair_desk_01: (dims) => (
    <group>
      {/* Seat */}
      <mesh position={[0, 0.42, 0]} castShadow>
        <boxGeometry args={[dims.width, 0.06, dims.depth]} />
        <meshStandardMaterial color="#8B6F47" roughness={0.7} />
      </mesh>
      {/* Backrest */}
      <mesh position={[0, 0.64, -dims.depth / 2 + 0.03]} castShadow>
        <boxGeometry args={[dims.width - 0.06, 0.4, 0.05]} />
        <meshStandardMaterial color="#7A5C3E" roughness={0.75} />
      </mesh>
      {/* Legs */}
      {[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sz], i) => (
        <mesh key={i} position={[sx * (dims.width / 2 - 0.05), 0.21, sz * (dims.depth / 2 - 0.05)]}>
          <cylinderGeometry args={[0.02, 0.02, 0.42, 6]} />
          <meshStandardMaterial color="#6B4E30" roughness={0.8} />
        </mesh>
      ))}
      {/* Seat cushion */}
      <mesh position={[0, 0.47, 0]} castShadow>
        <boxGeometry args={[dims.width - 0.08, 0.04, dims.depth - 0.08]} />
        <meshStandardMaterial color="#A0704A" roughness={0.9} />
      </mesh>
    </group>
  ),

  bookshelf_tall_01: (dims) => (
    <group>
      {/* Frame */}
      <mesh position={[0, dims.height / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[dims.width, dims.height, dims.depth]} />
        <meshStandardMaterial color="#6B4E30" roughness={0.75} />
      </mesh>
      {/* Shelves */}
      {[0.3, 0.66, 1.02, 1.38, 1.74].map((y, i) => (
        <mesh key={i} position={[0, y, 0.02]}>
          <boxGeometry args={[dims.width - 0.04, 0.02, dims.depth - 0.02]} />
          <meshStandardMaterial color="#7A5C3E" roughness={0.7} />
        </mesh>
      ))}
      {/* Books (coloured blocks on each shelf) */}
      {[0.4, 0.76, 1.12, 1.48].map((y, i) => (
        <mesh key={'b' + i} position={[Math.sin(i * 2) * 0.1, y + 0.08, 0.02]} castShadow>
          <boxGeometry args={[dims.width * 0.6, 0.14, dims.depth * 0.7]} />
          <meshStandardMaterial color={['#8B3A3A', '#3A5F8B', '#4A8B3A', '#8B7A3A'][i]} roughness={0.8} />
        </mesh>
      ))}
    </group>
  ),

  lamp_table_01: (dims) => (
    <group>
      {/* Base */}
      <mesh position={[0, 0.02, 0]} castShadow>
        <cylinderGeometry args={[0.06, 0.08, 0.04, 12]} />
        <meshStandardMaterial color="#C0A060" metalness={0.6} roughness={0.3} />
      </mesh>
      {/* Stem */}
      <mesh position={[0, 0.17, 0]}>
        <cylinderGeometry args={[0.015, 0.015, 0.26, 8]} />
        <meshStandardMaterial color="#C0A060" metalness={0.6} roughness={0.3} />
      </mesh>
      {/* Shade */}
      <mesh position={[0, 0.36, 0]}>
        <cylinderGeometry args={[0.06, 0.1, 0.15, 12, 1, true]} />
        <meshStandardMaterial color="#F5E6C8" roughness={0.9} side={THREE.DoubleSide} transparent opacity={0.85} />
      </mesh>
      {/* Glow bulb */}
      <mesh position={[0, 0.32, 0]}>
        <sphereGeometry args={[0.03, 8, 8]} />
        <meshStandardMaterial color="#FFE4B5" emissive="#FFCC66" emissiveIntensity={2} />
      </mesh>
    </group>
  ),

  lamp_floor_01: (dims) => (
    <group>
      {/* Base */}
      <mesh position={[0, 0.02, 0]} castShadow>
        <cylinderGeometry args={[0.12, 0.15, 0.04, 12]} />
        <meshStandardMaterial color="#333" metalness={0.5} roughness={0.4} />
      </mesh>
      {/* Pole */}
      <mesh position={[0, 0.8, 0]}>
        <cylinderGeometry args={[0.015, 0.015, 1.56, 8]} />
        <meshStandardMaterial color="#333" metalness={0.5} roughness={0.4} />
      </mesh>
      {/* Shade */}
      <mesh position={[0.15, 1.5, 0]}>
        <cylinderGeometry args={[0.08, 0.15, 0.2, 12, 1, true]} />
        <meshStandardMaterial color="#F5E6C8" roughness={0.9} side={THREE.DoubleSide} transparent opacity={0.8} />
      </mesh>
    </group>
  ),

  rug_rectangle_01: (dims) => (
    <mesh position={[0, 0.01, 0]} receiveShadow>
      <boxGeometry args={[dims.width, 0.02, dims.depth]} />
      <meshStandardMaterial color="#B0896D" roughness={0.95} />
    </mesh>
  ),

  plant_potted_01: (dims) => (
    <group>
      {/* Pot */}
      <mesh position={[0, 0.1, 0]} castShadow>
        <cylinderGeometry args={[0.1, 0.08, 0.2, 8]} />
        <meshStandardMaterial color="#8B4513" roughness={0.8} />
      </mesh>
      {/* Soil */}
      <mesh position={[0, 0.2, 0]}>
        <cylinderGeometry args={[0.09, 0.09, 0.02, 8]} />
        <meshStandardMaterial color="#3B2810" roughness={1} />
      </mesh>
      {/* Foliage */}
      <mesh position={[0, 0.38, 0]} castShadow>
        <sphereGeometry args={[0.15, 8, 6]} />
        <meshStandardMaterial color="#2D7A3A" roughness={0.85} />
      </mesh>
      <mesh position={[0.06, 0.32, 0.05]} castShadow>
        <sphereGeometry args={[0.1, 8, 6]} />
        <meshStandardMaterial color="#3A8B4A" roughness={0.85} />
      </mesh>
    </group>
  ),

  candle_01: () => (
    <group>
      <mesh position={[0, 0.06, 0]} castShadow>
        <cylinderGeometry args={[0.035, 0.04, 0.12, 8]} />
        <meshStandardMaterial color="#F5E6C8" roughness={0.9} />
      </mesh>
      {/* Wick */}
      <mesh position={[0, 0.13, 0]}>
        <cylinderGeometry args={[0.003, 0.003, 0.02, 4]} />
        <meshStandardMaterial color="#222" />
      </mesh>
      {/* Flame glow */}
      <mesh position={[0, 0.16, 0]}>
        <sphereGeometry args={[0.015, 6, 6]} />
        <meshStandardMaterial color="#FF8800" emissive="#FF6600" emissiveIntensity={5} transparent opacity={0.9} />
      </mesh>
    </group>
  ),

  mug_ceramic_01: () => (
    <group>
      <mesh position={[0, 0.045, 0]} castShadow>
        <cylinderGeometry args={[0.04, 0.035, 0.09, 12]} />
        <meshStandardMaterial color="#C4956A" roughness={0.85} />
      </mesh>
      {/* Handle */}
      <mesh position={[0.055, 0.05, 0]} rotation={[0, 0, Math.PI / 2]}>
        <torusGeometry args={[0.025, 0.007, 6, 12, Math.PI]} />
        <meshStandardMaterial color="#C4956A" roughness={0.85} />
      </mesh>
    </group>
  ),

  wardrobe_01: (dims) => (
    <group>
      <mesh position={[0, dims.height / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[dims.width, dims.height, dims.depth]} />
        <meshStandardMaterial color="#6B4E30" roughness={0.75} />
      </mesh>
      {/* Door line */}
      <mesh position={[0, dims.height / 2, dims.depth / 2 + 0.005]}>
        <boxGeometry args={[0.01, dims.height - 0.1, 0.005]} />
        <meshStandardMaterial color="#5A3D22" roughness={0.7} />
      </mesh>
      {/* Handles */}
      {[-0.08, 0.08].map((x, i) => (
        <mesh key={i} position={[x, dims.height / 2, dims.depth / 2 + 0.015]}>
          <cylinderGeometry args={[0.01, 0.01, 0.06, 6]} />
          <meshStandardMaterial color="#C0A060" metalness={0.7} roughness={0.3} />
        </mesh>
      ))}
    </group>
  ),

  sofa_two_seat_01: (dims) => (
    <group>
      <mesh position={[0, dims.height * 0.26, 0]} castShadow receiveShadow>
        <boxGeometry args={[dims.width * 0.94, dims.height * 0.34, dims.depth * 0.82]} />
        <meshStandardMaterial color="#526780" roughness={0.88} />
      </mesh>
      <mesh position={[0, dims.height * 0.68, -dims.depth * 0.34]} castShadow>
        <boxGeometry args={[dims.width * 0.94, dims.height * 0.56, dims.depth * 0.18]} />
        <meshStandardMaterial color="#40536d" roughness={0.9} />
      </mesh>
      {[-1, 1].map((side) => (
        <mesh key={side} position={[side * dims.width * 0.44, dims.height * 0.42, 0]} castShadow>
          <boxGeometry args={[dims.width * 0.12, dims.height * 0.58, dims.depth * 0.9]} />
          <meshStandardMaterial color="#40536d" roughness={0.9} />
        </mesh>
      ))}
      {[-1, 1].map((side) => (
        <mesh key={side} position={[side * dims.width * 0.22, dims.height * 0.48, -dims.depth * 0.08]} castShadow>
          <boxGeometry args={[dims.width * 0.42, dims.height * 0.1, dims.depth * 0.52]} />
          <meshStandardMaterial color={side < 0 ? '#8596ad' : '#9d8caf'} roughness={0.96} />
        </mesh>
      ))}
    </group>
  ),

  coffee_table_01: (dims) => (
    <group>
      <mesh position={[0, dims.height * 0.88, 0]} castShadow receiveShadow>
        <boxGeometry args={[dims.width, dims.height * 0.16, dims.depth]} />
        <meshStandardMaterial color="#9b714d" roughness={0.72} />
      </mesh>
      {[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z], i) => (
        <mesh key={i} position={[x * dims.width * 0.42, dims.height * 0.42, z * dims.depth * 0.38]} castShadow>
          <cylinderGeometry args={[0.025, 0.035, dims.height * 0.8, 8]} />
          <meshStandardMaterial color="#64492f" roughness={0.85} />
        </mesh>
      ))}
    </group>
  ),

  pillow_decorative_01: (dims) => (
    <mesh
      position={[0, dims.height * 0.55, 0]}
      rotation={[0.16, 0.1, -0.12]}
      scale={[dims.width * 0.5, dims.height * 0.5, dims.depth * 0.5]}
      castShadow
    >
      <sphereGeometry args={[1, 16, 12]} />
      <meshStandardMaterial color="#a47eac" roughness={0.98} />
    </mesh>
  ),

  curtain_pair_01: (dims) => (
    <group>
      <mesh position={[-dims.width * 0.28, dims.height * 0.5, 0]} castShadow>
        <boxGeometry args={[dims.width * 0.42, dims.height, dims.depth]} />
        <meshStandardMaterial color="#8d7ba8" roughness={0.96} />
      </mesh>
      <mesh position={[dims.width * 0.28, dims.height * 0.5, 0]} castShadow>
        <boxGeometry args={[dims.width * 0.42, dims.height, dims.depth]} />
        <meshStandardMaterial color="#a28eb8" roughness={0.96} />
      </mesh>
      <mesh position={[0, dims.height * 0.96, 0]}>
        <cylinderGeometry args={[0.025, 0.025, dims.width * 1.05, 8]} rotation={[0, 0, Math.PI / 2]} />
        <meshStandardMaterial color="#b9a477" metalness={0.55} roughness={0.35} />
      </mesh>
    </group>
  ),

  picture_frame_01: (dims) => (
    <group>
      {/* Frame */}
      <mesh castShadow>
        <boxGeometry args={[dims.width, dims.height, dims.depth + 0.02]} />
        <meshStandardMaterial color="#7A5C3E" roughness={0.7} />
      </mesh>
      {/* Canvas */}
      <mesh position={[0, 0, 0.015]}>
        <boxGeometry args={[dims.width - 0.06, dims.height - 0.06, 0.005]} />
        <meshStandardMaterial color="#D4A574" roughness={0.9} />
      </mesh>
    </group>
  ),

  window_arched_01: (dims) => (
    <group>
      {/* Frame */}
      <mesh>
        <boxGeometry args={[dims.width, dims.height, 0.08]} />
        <meshStandardMaterial color="#F5E6C8" roughness={0.7} transparent opacity={0.2} />
      </mesh>
      {/* Glow plane (sunset light) */}
      <mesh position={[0, 0, -0.05]}>
        <planeGeometry args={[dims.width - 0.1, dims.height - 0.1]} />
        <meshStandardMaterial color="#FF8844" emissive="#FF6622" emissiveIntensity={1.5} transparent opacity={0.6} />
      </mesh>
    </group>
  ),

  tree_large_01: (dims) => (
    <group>
      <mesh position={[0, dims.height * 0.3, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[dims.width * 0.08, dims.width * 0.12, dims.height * 0.62, 9]} />
        <meshStandardMaterial color="#69452d" roughness={0.95} />
      </mesh>
      {[[-0.22, 0.62, 0], [0.18, 0.72, 0.12], [0, 0.84, -0.18], [0.12, 0.94, 0]].map(([x, y, z], i) => (
        <mesh key={i} position={[x * dims.width, y * dims.height, z * dims.depth]} castShadow>
          <icosahedronGeometry args={[dims.width * (0.25 + (i % 2) * 0.04), 1]} />
          <meshStandardMaterial color={['#2f6942', '#39784a', '#467d4b', '#35613d'][i]} roughness={0.9} />
        </mesh>
      ))}
    </group>
  ),

  rock_cluster_01: (dims) => (
    <group>
      {[[0, 0.25, 0, 0.45], [-0.28, 0.18, 0.14, 0.3], [0.3, 0.16, -0.1, 0.28]].map(([x, y, z, size], i) => (
        <mesh key={i} position={[x * dims.width, y * dims.height, z * dims.depth]} scale={[1.2, 0.85, 1]} rotation={[0.1 * i, 0.3 * i, 0.05]}>
          <dodecahedronGeometry args={[size * Math.min(dims.width, dims.depth), 0]} />
          <meshStandardMaterial color={['#777b83', '#5f666e', '#92959a'][i]} roughness={0.95} />
        </mesh>
      ))}
    </group>
  ),

  crystal_cluster_01: (dims) => (
    <group>
      {[-0.28, 0, 0.25].map((x, i) => (
        <mesh key={i} position={[x * dims.width, dims.height * (0.34 + i * 0.12), (i % 2 ? 0.08 : -0.08) * dims.depth]} rotation={[0.08 * i, 0.2 * i, (i - 1) * 0.12]} castShadow>
          <octahedronGeometry args={[dims.height * (0.3 - i * 0.04), 0]} />
          <meshStandardMaterial color={['#92f3ff', '#d2a7ff', '#70d9ff'][i]} emissive={['#2fd9ef', '#8646d8', '#3185e5'][i]} emissiveIntensity={1.2} metalness={0.25} roughness={0.2} />
        </mesh>
      ))}
      <pointLight position={[0, dims.height * 0.4, 0]} color="#65dfff" intensity={1.2} distance={5} />
    </group>
  ),

  portal_ring_01: (dims) => (
    <group>
      <mesh position={[0, dims.height * 0.5, 0]} rotation={[0, 0, 0]}>
        <torusGeometry args={[dims.width * 0.36, dims.width * 0.035, 10, 40]} />
        <meshStandardMaterial color="#c8a4ff" emissive="#804cff" emissiveIntensity={1.8} metalness={0.55} roughness={0.2} />
      </mesh>
      <mesh position={[0, dims.height * 0.5, -0.03]}>
        <circleGeometry args={[dims.width * 0.34, 32]} />
        <meshBasicMaterial color="#294b91" transparent opacity={0.45} />
      </mesh>
      {[-1, 1].map((side) => (
        <mesh key={side} position={[side * dims.width * 0.38, dims.height * 0.25, 0]} castShadow>
          <cylinderGeometry args={[dims.width * 0.045, dims.width * 0.06, dims.height * 0.5, 8]} />
          <meshStandardMaterial color="#72618d" roughness={0.8} />
        </mesh>
      ))}
      <pointLight position={[0, dims.height * 0.55, 0.4]} color="#8f6bff" intensity={1.4} distance={7} />
    </group>
  ),

  mushroom_glowing_01: (dims) => (
    <group>
      <mesh position={[0, dims.height * 0.31, 0]} castShadow>
        <cylinderGeometry args={[dims.width * 0.12, dims.width * 0.16, dims.height * 0.58, 12]} />
        <meshStandardMaterial color="#e2c6a0" roughness={0.7} />
      </mesh>
      <mesh position={[0, dims.height * 0.72, 0]} scale={[1, 0.42, 1]} castShadow>
        <sphereGeometry args={[dims.width * 0.48, 18, 12]} />
        <meshStandardMaterial color="#a74ed8" emissive="#7a2cae" emissiveIntensity={1.5} roughness={0.35} />
      </mesh>
      {[-0.23, -0.08, 0.1, 0.25].map((x, i) => (
        <mesh key={i} position={[x * dims.width, dims.height * 0.75, (i % 2 ? 0.25 : -0.18) * dims.depth]}>
          <sphereGeometry args={[0.035, 8, 8]} />
          <meshBasicMaterial color="#c8fff4" />
        </mesh>
      ))}
      <pointLight position={[0, dims.height * 0.72, 0]} color="#b852ff" intensity={0.65} distance={4} />
    </group>
  ),

  floating_island_01: (dims) => (
    <group>
      <mesh position={[0, dims.height * 0.3, 0]} rotation={[Math.PI, 0, 0]} castShadow>
        <coneGeometry args={[dims.width * 0.5, dims.height * 0.72, 7]} />
        <meshStandardMaterial color="#65594d" roughness={0.95} />
      </mesh>
      <mesh position={[0, dims.height * 0.62, 0]} scale={[1, 0.22, 1]} receiveShadow>
        <sphereGeometry args={[dims.width * 0.49, 18, 12]} />
        <meshStandardMaterial color="#56874a" roughness={0.95} />
      </mesh>
      <mesh position={[0, dims.height * 0.78, 0]} scale={[0.36, 0.12, 0.3]}>
        <sphereGeometry args={[dims.width * 0.5, 12, 8]} />
        <meshStandardMaterial color="#70a856" roughness={0.9} />
      </mesh>
    </group>
  ),

  cloud_cluster_01: (dims) => (
    <group>
      {[-0.28, 0, 0.28].map((x, i) => (
        <mesh key={i} position={[x * dims.width, (i % 2) * dims.height * 0.16, (i - 1) * dims.depth * 0.12]} scale={[1.2, 0.75, 0.85]}>
          <sphereGeometry args={[dims.height * 0.46, 14, 10]} />
          <meshStandardMaterial color={i % 2 ? '#f3e7ff' : '#cceeff'} emissive="#7468bb" emissiveIntensity={0.35} roughness={0.4} transparent opacity={0.88} />
        </mesh>
      ))}
    </group>
  ),
};

/* Default fallback for unknown assets */
const FallbackAsset = ({ dims }) => (
  <mesh position={[0, (dims?.height || 0.5) / 2, 0]} castShadow>
    <boxGeometry args={[dims?.width || 0.5, dims?.height || 0.5, dims?.depth || 0.5]} />
    <meshStandardMaterial color="#888" wireframe />
  </mesh>
);


/* ─── Real 3D Model Loader (GLB / Objaverse) with Bounding Box Normalization ─── */

function GLBAsset({ url, dims, fallback }) {
  const [model, setModel] = useState(null);
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    if (!url) return;
    let cancelled = false;
    loadGLTF(url)
      .then((gltf) => {
        if (cancelled) return;
        const scene = gltf.scene.clone(true);

        // Compute original bounding box
        const box = new THREE.Box3().setFromObject(scene);
        const size = new THREE.Vector3();
        box.getSize(size);
        const center = new THREE.Vector3();
        box.getCenter(center);

        // Center horizontally and align pivot to bottom (Y=0)
        scene.position.x -= center.x;
        scene.position.y -= box.min.y;
        scene.position.z -= center.z;

        // Auto-normalize scale to match intended bounding box if available
        if (dims && size.x > 0.001 && size.y > 0.001 && size.z > 0.001) {
          const sx = dims.width / size.x;
          const sy = dims.height / size.y;
          const sz = dims.depth / size.z;
          const uniformScale = Math.min(sx, sy, sz);
          scene.scale.set(uniformScale, uniformScale, uniformScale);
        }

        // Enable casting and receiving shadows across all submeshes
        scene.traverse((node) => {
          if (node.isMesh) {
            node.castShadow = true;
            node.receiveShadow = true;
          }
        });

        setModel(scene);
      })
      .catch((error) => {
        if (!cancelled) {
          if (!failedGLBWarnings.has(url)) {
            failedGLBWarnings.add(url);
            console.warn(`Could not load ${url}; using its procedural model instead.`, error);
          }
          setHasError(true);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [url, dims]);

  if (hasError || !model) {
    return fallback;
  }

  return <primitive object={model} />;
}

const gltfLoader = new GLTFLoader();
const gltfCache = new Map();
const failedGLBWarnings = new Set();

function loadGLTF(url) {
  if (!gltfCache.has(url)) {
    const request = new Promise((resolve, reject) => {
      gltfLoader.load(url, resolve, undefined, reject);
    });
    gltfCache.set(url, request);
    request.catch(() => {
      if (gltfCache.get(url) === request) gltfCache.delete(url);
    });
  }
  return gltfCache.get(url);
}


/* ─── Asset component ──────────────────────────────────────────────────────── */

function PlacedAsset({ assetDef, placement, catalogue }) {
  const catEntry = useMemo(
    () => catalogue.find((a) => a.id === assetDef),
    [assetDef, catalogue]
  );
  const dims = catEntry?.dimensions || { width: 0.5, height: 0.5, depth: 0.5 };
  const pos = placement.position || [0, 0, 0];
  const rot = (placement.rotation || [0, 0, 0]).map((d) => (d * Math.PI) / 180);
  const scl = placement.scale || [1, 1, 1];

  const Builder = ASSET_BUILDERS[assetDef];
  const fallbackMesh = Builder ? Builder(dims) : <FallbackAsset dims={dims} />;

  // Support local Objaverse download path or explicit model_url
  const glbUrl =
    placement.model_url ||
    (placement.file_path ? `/${placement.file_path}` : null) ||
    (catEntry?.file_path ? `/${catEntry.file_path}` : null);

  return (
    <group position={pos} rotation={rot} scale={scl}>
      {glbUrl ? (
        <GLBAsset url={glbUrl} dims={dims} fallback={fallbackMesh} />
      ) : (
        fallbackMesh
      )}
    </group>
  );
}


/* ─── Room shell (floor, walls, ceiling) ──────────────────────────────────── */

function Room({ room, openAir }) {
  const w = room.width || 5;
  const d = room.depth || 4.5;
  const h = room.height || 2.8;
  const floorColor = room.floor_color || '#5c3a1e';
  const wallColor = room.wall_color || '#e8ddd0';
  const ceilColor = room.ceiling_color || '#f0ebe4';

  return (
    <group>
      {/* Floor */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[w, d]} />
        <meshStandardMaterial color={floorColor} roughness={0.85} />
      </mesh>

      {!openAir && (
        <>
          <mesh position={[0, h / 2, -d / 2]} receiveShadow>
            <planeGeometry args={[w, h]} />
            <meshStandardMaterial color={wallColor} roughness={0.9} />
          </mesh>
          <mesh position={[-w / 2, h / 2, 0]} rotation={[0, Math.PI / 2, 0]} receiveShadow>
            <planeGeometry args={[d, h]} />
            <meshStandardMaterial color={wallColor} roughness={0.9} />
          </mesh>
          <mesh position={[w / 2, h / 2, 0]} rotation={[0, -Math.PI / 2, 0]} receiveShadow>
            <planeGeometry args={[d, h]} />
            <meshStandardMaterial color={wallColor} roughness={0.9} />
          </mesh>
          <mesh position={[0, h, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <planeGeometry args={[w, d]} />
            <meshStandardMaterial color={ceilColor} roughness={0.95} />
          </mesh>
        </>
      )}
    </group>
  );
}

function createPointGeometry(count, seed, width, height, depth, minHeight = 0) {
  let state = seed >>> 0;
  const random = () => {
    state += 0x6d2b79f5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) {
    positions[i * 3] = (random() - 0.5) * width;
    positions[i * 3 + 1] = minHeight + random() * height;
    positions[i * 3 + 2] = (random() - 0.5) * depth;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  return geometry;
}

function Terrain({ room, seed }) {
  const geometry = useMemo(() => {
    const terrain = new THREE.PlaneGeometry(room.width, room.depth, 36, 36);
    const positions = terrain.attributes.position;
    const phase = (seed % 1000) / 1000;
    for (let i = 0; i < positions.count; i += 1) {
      const x = positions.getX(i);
      const z = positions.getY(i);
      const elevation = (
        Math.sin(x * 0.48 + phase * 7) * Math.cos(z * 0.36 - phase * 4)
        + Math.sin((x + z) * 0.19 + phase * 11) * 0.35
      ) * 0.12;
      positions.setZ(i, elevation);
    }
    positions.needsUpdate = true;
    terrain.computeVertexNormals();
    return terrain;
  }, [room.depth, room.width, seed]);

  return (
    <mesh geometry={geometry} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.015, 0]} receiveShadow>
      <meshStandardMaterial color={room.floor_color || '#536343'} roughness={0.96} />
    </mesh>
  );
}

function Atmosphere({ effects = {}, room, seed, backgroundColor, openAir }) {
  const animatedParticles = useRef();
  const extent = Math.max(room.width, room.depth);
  const stars = useMemo(
    () => createPointGeometry(effects.stars ? 280 : 0, seed + 17, 44, 28, 44, 5),
    [effects.stars, seed],
  );
  const bubbles = useMemo(
    () => createPointGeometry(effects.bubbles ? 100 : 0, seed + 31, extent, room.height, extent),
    [effects.bubbles, extent, room.height, seed],
  );
  const motes = useMemo(
    () => createPointGeometry(effects.motes ? 150 : 0, seed + 53, extent, room.height, extent),
    [effects.motes, extent, room.height, seed],
  );

  useFrame((_, delta) => {
    if (animatedParticles.current && (effects.bubbles || effects.motes)) {
      animatedParticles.current.rotation.y += delta * 0.008;
    }
  });

  return (
    <>
      {openAir && (
        <mesh>
          <sphereGeometry args={[48, 24, 16]} />
          <meshBasicMaterial color={backgroundColor} side={THREE.BackSide} fog />
        </mesh>
      )}
      {effects.stars && (
        <points geometry={stars}>
          <pointsMaterial color="#e4dcff" size={0.09} sizeAttenuation transparent opacity={0.9} depthWrite={false} />
        </points>
      )}
      {(effects.bubbles || effects.motes) && (
        <group ref={animatedParticles}>
          {effects.bubbles && (
            <points geometry={bubbles}>
              <pointsMaterial color="#8beaff" size={0.11} sizeAttenuation transparent opacity={0.42} depthWrite={false} />
            </points>
          )}
          {effects.motes && (
            <points geometry={motes}>
              <pointsMaterial color="#d5a5ff" size={0.075} sizeAttenuation transparent opacity={0.7} depthWrite={false} />
            </points>
          )}
        </group>
      )}
    </>
  );
}


/* ─── Lighting setup ──────────────────────────────────────────────────────── */

function SceneLighting({ lighting }) {
  const amb = lighting?.ambient || {};
  const dir = lighting?.directional || {};
  const points = lighting?.point_lights || [];

  return (
    <>
      <ambientLight color={amb.color || '#ffddaa'} intensity={amb.intensity ?? 0.3} />

      {dir.color && (
        <directionalLight
          color={dir.color}
          intensity={dir.intensity ?? 1}
          position={dir.position || [4, 3, -1]}
          castShadow={dir.cast_shadows !== false}
          shadow-mapSize-width={1024}
          shadow-mapSize-height={1024}
          shadow-camera-left={-5}
          shadow-camera-right={5}
          shadow-camera-top={5}
          shadow-camera-bottom={-5}
          shadow-bias={-0.001}
        />
      )}

      {points.map((pl, i) => (
        <pointLight
          key={i}
          color={pl.color || '#ffc570'}
          intensity={pl.intensity ?? 0.5}
          position={pl.position || [0, 1, 0]}
          distance={pl.distance || 5}
          castShadow
          shadow-mapSize-width={512}
          shadow-mapSize-height={512}
        />
      ))}
    </>
  );
}


/* ─── Camera controller ───────────────────────────────────────────────────── */

function CameraSetup({ camera }) {
  const { camera: cam } = useThree();
  const controlsRef = useRef();
  const defaultTarget = [0, 0.9, 0];
  const target = camera?.target || defaultTarget;

  useEffect(() => {
    const pos = camera?.position || [0, 2.4, 6];
    cam.position.set(...pos);

    const lookTarget = new THREE.Vector3(...target);
    cam.lookAt(lookTarget);

    if (controlsRef.current) {
      controlsRef.current.target.copy(lookTarget);
      controlsRef.current.update();
    }

    if (camera?.fov) {
      cam.fov = camera.fov;
      cam.updateProjectionMatrix();
    }
  }, [camera, cam, target]);

  return (
    <OrbitControls
      ref={controlsRef}
      target={target}
      enablePan
      enableZoom
      enableRotate
      maxPolarAngle={Math.PI / 2 + 0.1}
      minDistance={1}
      maxDistance={40}
      dampingFactor={0.08}
      enableDamping
    />
  );
}


/* ─── Main renderer ────────────────────────────────────────────────────────── */

export default function WorldRenderer({ scenePlan, catalogue }) {
  if (!scenePlan || !scenePlan.room) {
    return (
      <div className="flex items-center justify-center h-full text-white/30 text-sm">
        No scene plan loaded
      </div>
    );
  }

  const bgColor = scenePlan.lighting?.background_color || '#1a0e06';
  const fog = scenePlan.mood?.fog;
  const toneExposure = scenePlan.mood?.tone_mapping_exposure ?? 1.0;
  const catalogueAssets = catalogue?.assets || [];
  const openAir = scenePlan.environment_type !== 'interior';
  const seed = Number.isInteger(scenePlan._meta?.seed) ? scenePlan._meta.seed : 1;

  return (
    <Canvas
      shadows
      gl={{
        antialias: true,
        toneMapping: THREE.ACESFilmicToneMapping,
        toneMappingExposure: toneExposure,
      }}
      camera={{
        position: scenePlan.camera?.position || [0, 2.4, 6],
        fov: scenePlan.camera?.fov || 50,
        near: 0.1,
        far: 100,
      }}
      style={{ background: bgColor }}
    >
      {/* Fog */}
      {fog && <fog attach="fog" args={[fog.color, fog.near, fog.far]} />}

      {/* Lighting */}
      <SceneLighting lighting={scenePlan.lighting} />

      <Atmosphere
        effects={scenePlan.environment_effects}
        room={scenePlan.room}
        seed={seed}
        backgroundColor={bgColor}
        openAir={openAir}
      />

      {/* Room */}
      <Room room={scenePlan.room} openAir={openAir} />
      {scenePlan.environment_effects?.terrain && (
        <Terrain room={scenePlan.room} seed={seed} />
      )}

      {/* Assets */}
      {(scenePlan.placed_assets || []).map((placement) => (
        <PlacedAsset
          key={placement.instance_id}
          assetDef={placement.asset_id}
          placement={placement}
          catalogue={catalogueAssets}
        />
      ))}

      {/* Camera controls */}
      <CameraSetup camera={scenePlan.camera} />

      {/* Subtle contact shadow on the floor */}
      <ContactShadows
        position={[0, 0.001, 0]}
        opacity={0.35}
        scale={10}
        blur={2}
        far={3}
      />
    </Canvas>
  );
}


/* ─── GLB Loader (for future use) ──────────────────────────────────────────
   When real .glb models are available, use this component:

   import { useGLTF } from '@react-three/drei';

   function GLBAsset({ url, placement }) {
     const { scene } = useGLTF(url);
     const cloned = useMemo(() => scene.clone(), [scene]);
     const pos = placement.position || [0,0,0];
     const rot = (placement.rotation || [0,0,0]).map(d => d * Math.PI / 180);
     const scl = placement.scale || [1,1,1];

     return (
       <primitive
         object={cloned}
         position={pos}
         rotation={rot}
         scale={scl}
         castShadow
         receiveShadow
       />
     );
   }
──────────────────────────────────────────────────────────────────────────── */
