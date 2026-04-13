import type { CategoryLibraryEntry } from '../types/level-editor';

export const CATEGORY_LIBRARY: CategoryLibraryEntry[] = [
  { category: 'Fruit', items: ['Apple', 'Banana', 'Orange', 'Grape', 'Mango', 'Pear', 'Peach', 'Cherry', 'Lemon', 'Watermelon'] },
  { category: 'Animal', items: ['Dog', 'Cat', 'Lion', 'Elephant', 'Tiger', 'Rabbit', 'Bear', 'Fox', 'Panda', 'Zebra'] },
  { category: 'Vehicle', items: ['Car', 'Bike', 'Bus', 'Train', 'Ship', 'Plane', 'Truck', 'Scooter', 'Subway', 'Helicopter'] },
  { category: 'Sports', items: ['Football', 'Tennis', 'Basketball', 'Golf', 'Baseball', 'Boxing', 'Volleyball', 'Badminton', 'Swimming', 'Rugby'] },
  { category: 'Weather', items: ['Rain', 'Snow', 'Wind', 'Cloud', 'Storm', 'Sun', 'Fog', 'Thunder', 'Hail', 'Rainbow'] },
  { category: 'School', items: ['Book', 'Pen', 'Ruler', 'Eraser', 'Notebook', 'Bag', 'Pencil', 'Marker', 'Scissors', 'Glue'] },
  { category: 'Kitchen', items: ['Spoon', 'Fork', 'Knife', 'Plate', 'Cup', 'Pan', 'Pot', 'Bowl', 'Kettle', 'Chopsticks'] },
  { category: 'Music', items: ['Piano', 'Guitar', 'Drum', 'Violin', 'Trumpet', 'Flute', 'Saxophone', 'Cello', 'Harp', 'Clarinet'] },
  { category: 'Nature', items: ['Tree', 'Flower', 'Leaf', 'River', 'Mountain', 'Stone', 'Forest', 'Ocean', 'Desert', 'Valley'] },
  { category: 'Clothes', items: ['Shirt', 'Pants', 'Hat', 'Shoes', 'Socks', 'Jacket', 'Skirt', 'Scarf', 'Gloves', 'Belt'] },
  { category: 'Technology', items: ['Phone', 'Laptop', 'Tablet', 'Camera', 'Mouse', 'Keyboard', 'Monitor', 'Speaker', 'Printer', 'Router'] },
  { category: 'Food', items: ['Bread', 'Cheese', 'Rice', 'Noodle', 'Soup', 'Egg', 'Pizza', 'Burger', 'Salad', 'Steak'] },
];

export const DIFFICULTY_COMPLEXITY_WEIGHTS: Record<string, Array<{ c: number; w: number }>> = {
  A: [
    { c: 0, w: 0.85 },
    { c: 1, w: 0.12 },
    { c: 2, w: 0.03 },
  ],
  B: [
    { c: 0, w: 0.55 },
    { c: 1, w: 0.3 },
    { c: 2, w: 0.15 },
  ],
  C: [
    { c: 0, w: 0.38 },
    { c: 1, w: 0.35 },
    { c: 2, w: 0.27 },
  ],
  D: [
    { c: 0, w: 0.2 },
    { c: 1, w: 0.33 },
    { c: 2, w: 0.47 },
  ],
  E: [
    { c: 0, w: 0.12 },
    { c: 1, w: 0.28 },
    { c: 2, w: 0.6 },
  ],
};

export const DIFFICULTY_TRIPLES: Record<string, number> = {
  A: 8,
  B: 12,
  C: 15,
  D: 18,
  E: 21,
};
