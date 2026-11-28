declare namespace google {
  namespace maps {
    class LatLng {
      constructor(lat: number, lng: number);
      lat(): number;
      lng(): number;
    }

    class LatLngBounds {
      constructor(sw?: unknown, ne?: unknown);
    }

    class Polyline {
      constructor(opts?: Record<string, unknown>);
      setOptions(opts: Record<string, unknown>): void;
      setMap(map: unknown): void;
      addListener(eventName: string, handler: () => void): void;
    }

    class TrafficLayer {
      setMap(map: unknown): void;
    }

    namespace places {
      class AutocompleteSessionToken {}

      interface AutocompleteSuggestion {
        placePrediction?: {
          text: { text: string };
          toPlace(): Place;
        };
      }

      class Place {
        displayName?: string;
        formattedAddress?: string;
        location?: LatLng;
        fetchFields(opts: { fields: string[] }): Promise<void>;
      }

      const AutocompleteSuggestion: {
        fetchAutocompleteSuggestions(req: {
          input: string;
          sessionToken?: AutocompleteSessionToken;
        }): Promise<{ suggestions: AutocompleteSuggestion[] }>;
      };
    }

    namespace routes {
      const Route: {
        computeRoutes(req: Record<string, unknown>): Promise<{ routes?: any[] }>;
      };
      const TravelMode: Record<string, string>;
    }
  }
}
