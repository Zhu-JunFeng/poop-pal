Component({ properties: { theme: {type:String,value:"light"}, loading: Boolean, error: String, offline: Boolean }, methods: { retry() { this.triggerEvent('retry'); } } });
