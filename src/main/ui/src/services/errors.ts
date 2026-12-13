export type DataErrorCode = 'NOT_FOUND' | 'UNSUPPORTED_FILTER' | 'API_ERROR' | 'INVALID_ARGUMENT'

export class DataServiceError extends Error {
  constructor(public readonly code: DataErrorCode, message: string) {
    super(message)
    this.name = 'DataServiceError'
  }
}
