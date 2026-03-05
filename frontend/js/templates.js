/**
 * Extended House Templates
 */

const HouseTemplates = {
  'apartment-1bed': {
    name: '1 Bedroom Apartment',
    description: '45m² one bedroom apartment layout',
    rooms: (u) => [
      { type: 'livingRoom', label: 'Living Room',  x: 0,    y: 0,    width: 5*u,  height: 4*u  },
      { type: 'kitchen',    label: 'Kitchen',      x: 5*u,  y: 0,    width: 3*u,  height: 4*u  },
      { type: 'bedroom',    label: 'Bedroom',       x: 0,    y: 4*u,  width: 4.5*u,height: 3.5*u},
      { type: 'bathroom',   label: 'Bathroom',      x: 4.5*u,y: 4*u,  width: 2*u,  height: 2*u  },
      { type: 'hallway',    label: 'Hallway',       x: 4.5*u,y: 6*u,  width: 2*u,  height: 1.5*u},
    ]
  },

  'family-home': {
    name: 'Family Home',
    description: '130m² family home with 4 bedrooms',
    rooms: (u) => [
      { type: 'livingRoom', label: 'Living Room',    x: 0,    y: 0,    width: 8*u,  height: 5*u  },
      { type: 'dining',     label: 'Dining Room',    x: 8*u,  y: 0,    width: 5*u,  height: 3*u  },
      { type: 'kitchen',    label: 'Kitchen',        x: 8*u,  y: 3*u,  width: 5*u,  height: 3*u  },
      { type: 'bedroom',    label: 'Master Bedroom', x: 0,    y: 5*u,  width: 5*u,  height: 4.5*u},
      { type: 'bathroom',   label: 'Ensuite',        x: 5*u,  y: 5*u,  width: 2.5*u,height: 2.5*u},
      { type: 'bedroom',    label: 'Bedroom 2',      x: 0,    y: 9.5*u,width: 4*u,  height: 3.5*u},
      { type: 'bedroom',    label: 'Bedroom 3',      x: 4*u,  y: 9.5*u,width: 4*u,  height: 3.5*u},
      { type: 'bedroom',    label: 'Bedroom 4',      x: 8*u,  y: 9.5*u,width: 4*u,  height: 3.5*u},
      { type: 'bathroom',   label: 'Main Bathroom',  x: 5*u,  y: 7.5*u,width: 2.5*u,height: 2*u  },
      { type: 'laundry',    label: 'Laundry',        x: 7.5*u,y: 7.5*u,width: 2*u,  height: 2*u  },
      { type: 'office',     label: 'Study',          x: 9.5*u,y: 7.5*u,width: 3*u,  height: 2*u  },
      { type: 'garage',     label: 'Garage',         x: 0,    y: 13*u, width: 6*u,  height: 5*u  },
    ]
  }
};