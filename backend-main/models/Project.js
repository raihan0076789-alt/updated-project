import mongoose from 'mongoose';

const roomSchema = new mongoose.Schema({
  id: String,
  name: String,
  type: String,
  x: Number,
  y: Number,
  width: Number,
  height: Number,
  floor: { type: Number, default: 0 },
  color: String,
  doors: [mongoose.Schema.Types.Mixed],
  windows: [mongoose.Schema.Types.Mixed],
  furniture: [mongoose.Schema.Types.Mixed]
}, { _id: false });

const floorSchema = new mongoose.Schema({
  id: Number,
  name: String,
  height: { type: Number, default: 280 },
  rooms: [roomSchema]
}, { _id: false });

const projectSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true
  },
  name: {
    type: String,
    required: [true, 'Project name is required'],
    trim: true,
    maxlength: 100
  },
  description: {
    type: String,
    trim: true,
    maxlength: 500,
    default: ''
  },
  thumbnail: {
    type: String,
    default: null
  },
  style: {
    type: String,
    enum: ['modern', 'minimalist', 'traditional', 'luxury', 'contemporary', 'industrial'],
    default: 'modern'
  },
  floors: [floorSchema],
  settings: {
    gridSize: { type: Number, default: 20 },
    snapToGrid: { type: Boolean, default: true },
    showDimensions: { type: Boolean, default: true },
    showGrid: { type: Boolean, default: true },
    unit: { type: String, enum: ['metric', 'imperial'], default: 'metric' },
    scale: { type: Number, default: 100 },
    wallThickness: { type: Number, default: 15 }
  },
  metadata: {
    totalArea: { type: Number, default: 0 },
    floorsCount: { type: Number, default: 1 },
    roomsCount: { type: Number, default: 0 },
    lastModified: { type: Date, default: Date.now }
  },
  isPublic: { type: Boolean, default: false },
  tags: [String]
}, {
  timestamps: true
});

// Update metadata before save
projectSchema.pre('save', function(next) {
  this.metadata.lastModified = new Date();
  this.metadata.floorsCount = this.floors.length;
  this.metadata.roomsCount = this.floors.reduce((acc, f) => acc + f.rooms.length, 0);
  this.metadata.totalArea = this.floors.reduce((acc, f) =>
    acc + f.rooms.reduce((racc, r) => racc + (r.width * r.height) / 10000, 0), 0
  );
  next();
});

export default mongoose.model('Project', projectSchema);