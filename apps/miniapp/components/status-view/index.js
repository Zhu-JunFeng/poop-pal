Component({ properties: { loading: Boolean, error: String, offline: Boolean }, methods: { retry() { this.triggerEvent('retry'); } } });
