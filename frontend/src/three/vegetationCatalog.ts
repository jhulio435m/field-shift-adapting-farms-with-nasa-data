export const vegetationCatalog = [
  {
    "id": "Apple",
    "label": "Manzano",
    "stages": [
      "Apple_1.glb",
      "Apple_2.glb",
      "Apple_3.glb",
      "Apple_4.glb"
    ],
    "harvested": "Apple_Harvested.glb"
  },
  {
    "id": "Bamboo",
    "label": "Bambú",
    "stages": [
      "Bamboo_1.glb",
      "Bamboo_2.glb",
      "Bamboo_3.glb",
      "Bamboo_4.glb"
    ],
    "harvested": null
  },
  {
    "id": "Beet",
    "label": "Remolacha",
    "stages": [
      "Beet_1.glb",
      "Beet_2.glb",
      "Beet_3.glb",
      "Beet_4.glb"
    ],
    "harvested": null
  },
  {
    "id": "BushBerries",
    "label": "Arbusto de bayas",
    "stages": [
      "BushBerries_1.glb",
      "BushBerries_2.glb",
      "BushBerries_3.glb",
      "BushBerries_4.glb"
    ],
    "harvested": "BushBerries_Harvested.glb"
  },
  {
    "id": "Cactus",
    "label": "Cactus",
    "stages": [
      "Cactus_1.glb",
      "Cactus_2.glb",
      "Cactus_3.glb",
      "Cactus_4.glb"
    ],
    "harvested": "Cactus_Harvested.glb"
  },
  {
    "id": "Carrot",
    "label": "Zanahoria",
    "stages": [
      "Carrot_1.glb",
      "Carrot_2.glb",
      "Carrot_3.glb",
      "Carrot_4.glb"
    ],
    "harvested": null
  },
  {
    "id": "Corn",
    "label": "Maíz",
    "stages": [
      "Corn_1.glb",
      "Corn_2.glb",
      "Corn_3.glb",
      "Corn_4.glb"
    ],
    "harvested": "Corn_Harvested.glb"
  },
  {
    "id": "Flower",
    "label": "Flores",
    "stages": [
      "Flower_1.glb",
      "Flower_2.glb",
      "Flower_3.glb",
      "Flower_4.glb"
    ],
    "harvested": null
  },
  {
    "id": "Grass",
    "label": "Pasto",
    "stages": [
      "Grass_1.glb",
      "Grass_2.glb",
      "Grass_3.glb",
      "Grass_4.glb"
    ],
    "harvested": null
  },
  {
    "id": "Lettuce",
    "label": "Lechuga",
    "stages": [
      "Lettuce_1.glb",
      "Lettuce_2.glb",
      "Lettuce_3.glb",
      "Lettuce_4.glb"
    ],
    "harvested": "Lettuce_Harvested.glb"
  },
  {
    "id": "Mushroom",
    "label": "Hongos",
    "stages": [
      "Mushroom_1.glb",
      "Mushroom_2.glb",
      "Mushroom_3.glb",
      "Mushroom_4.glb"
    ],
    "harvested": "Mushroom_Harvested.glb"
  },
  {
    "id": "Orange",
    "label": "Naranjo",
    "stages": [
      "Orange_1.glb",
      "Orange_2.glb",
      "Orange_3.glb",
      "Orange_4.glb"
    ],
    "harvested": "Orange_Harvested.glb"
  },
  {
    "id": "PalmTree",
    "label": "Palmera",
    "stages": [
      "PalmTree_1.glb",
      "PalmTree_2.glb",
      "PalmTree_3.glb",
      "PalmTree_4.glb"
    ],
    "harvested": "PalmTree_Harvested.glb"
  },
  {
    "id": "Pumpkin",
    "label": "Zapallo",
    "stages": [
      "Pumpkin_1.glb",
      "Pumpkin_2.glb",
      "Pumpkin_3.glb",
      "Pumpkin_4.glb"
    ],
    "harvested": "Pumpkin_Harvested.glb"
  },
  {
    "id": "Rice",
    "label": "Arroz",
    "stages": [
      "Rice_1.glb",
      "Rice_2.glb",
      "Rice_3.glb",
      "Rice_4.glb"
    ],
    "harvested": null
  },
  {
    "id": "Tomato",
    "label": "Tomate",
    "stages": [
      "Tomato_1.glb",
      "Tomato_2.glb",
      "Tomato_3.glb",
      "Tomato_4.glb"
    ],
    "harvested": "Tomato_Harvested.glb"
  },
  {
    "id": "Watermelon",
    "label": "Sandía",
    "stages": [
      "Watermelon_1.glb",
      "Watermelon_2.glb",
      "Watermelon_3.glb",
      "Watermelon_4.glb"
    ],
    "harvested": "Watermelon_Harvested.glb"
  },
  {
    "id": "Wheat",
    "label": "Trigo",
    "stages": [
      "Wheat_1.glb",
      "Wheat_2.glb",
      "Wheat_3.glb",
      "Wheat_4.glb"
    ],
    "harvested": null
  }
] as const;
export type VegetationId = typeof vegetationCatalog[number]["id"];
export type GrowthStage = 1 | 2 | 3 | 4 | "harvested";
export function modelUrl(id: VegetationId, stage: GrowthStage) { const entry = vegetationCatalog.find(v => v.id === id)!; return "/models/vegetation/" + (stage === "harvested" ? (entry.harvested ?? entry.stages[3]) : entry.stages[stage - 1]); }

/** Real planting spacing (m) and mature height (m) per GLB species, for the true-scale twin. */
export const vegetationSpacing: Record<VegetationId, { row: number; plant: number; height: number }> = {
  Apple: { row: 5, plant: 4, height: 4 },
  Bamboo: { row: 3, plant: 2, height: 8 },
  Beet: { row: 0.45, plant: 0.12, height: 0.35 },
  BushBerries: { row: 2.5, plant: 1, height: 1.5 },
  Cactus: { row: 2, plant: 1.5, height: 1.5 },
  Carrot: { row: 0.35, plant: 0.06, height: 0.3 },
  Corn: { row: 0.75, plant: 0.25, height: 2.2 },
  Flower: { row: 0.4, plant: 0.25, height: 0.5 },
  Grass: { row: 0.2, plant: 0.15, height: 0.35 },
  Lettuce: { row: 0.4, plant: 0.3, height: 0.25 },
  Mushroom: { row: 0.3, plant: 0.3, height: 0.1 },
  Orange: { row: 6, plant: 4, height: 4 },
  PalmTree: { row: 8, plant: 8, height: 9 },
  Pumpkin: { row: 2, plant: 1, height: 0.5 },
  Rice: { row: 0.2, plant: 0.15, height: 0.9 },
  Tomato: { row: 1, plant: 0.45, height: 1.2 },
  Watermelon: { row: 2, plant: 1, height: 0.4 },
  Wheat: { row: 0.2, plant: 0.1, height: 1 },
};
