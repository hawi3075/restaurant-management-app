const mongoose = require('mongoose');

const menuItemSchema = new mongoose.Schema({
  name: { type: String, required: true },
  category: { 
    type: String, 
    enum: ['Breakfast', 'Lunch', 'Dinner', 'Drinks', 'Desserts', 'Fast Food'], 
    required: true 
  },
  description: { type: String },
  price: { type: Number, required: true, min: 0 },
  preparationTime: { type: Number, required: true, default: 15 }, // now has a safe default
  image: { type: String }, // A URL, or an uploaded photo as a base64 data URI
  availabilityStatus: { type: Boolean, default: true },
  rating: { type: Number, default: 5.0 },
  style: { 
    type: String, 
    enum: ['Modern', 'Traditional'], 
    default: 'Modern' 
  },
}, { timestamps: true });

// Finds dishes without their photos. Uploaded photos are stored inside the
// document, so listing them directly is a 24 MB download. Each one is swapped
// for a short /api/menu/:id/image link that the browser can load and cache.
menuItemSchema.statics.listLight = function listLight(match = {}) {
  return this.aggregate([
    { $match: match },
    {
      $set: {
        image: {
          $cond: [
            { $regexMatch: { input: { $ifNull: ['$image', ''] }, regex: '^data:' } },
            {
              $concat: [
                '/api/menu/', { $toString: '$_id' }, '/image?v=',
                { $toString: { $toLong: { $ifNull: ['$updatedAt', { $toDate: '$_id' }] } } },
              ],
            },
            '$image',
          ],
        },
      },
    },
  ]);
};

module.exports = mongoose.model('MenuItem', menuItemSchema);
