// Schemas + GraphQL document strings for the GitHub seam.
//
// Kept separate from the service so the service file is implementation, not
// data declarations. Every `Schema.Struct` and every GraphQL query/fragment
// the service uses lives here, plus the derived type aliases callers may need.

import { Schema } from "effect"
import { DiffCommentSide } from "../../features/pullRequests/model/domain.js"

// ---------------------------------------------------------------------------
// Field-level building blocks
// ---------------------------------------------------------------------------

const NullableString = Schema.NullOr(Schema.String)
const OptionalNullableString = Schema.optionalKey(NullableString)
const OptionalNullableNumber = Schema.optionalKey(Schema.NullOr(Schema.Number))

export const RawCheckContextSchema = Schema.Union([
	Schema.Struct({
		__typename: Schema.tag("CheckRun"),
		name: OptionalNullableString,
		status: OptionalNullableString,
		conclusion: OptionalNullableString,
	}),
	Schema.Struct({
		__typename: Schema.tag("StatusContext"),
		context: OptionalNullableString,
		state: OptionalNullableString,
	}),
]).pipe(Schema.toTaggedUnion("__typename"))

const RawAuthorSchema = Schema.NullOr(Schema.Struct({ login: Schema.String, avatarUrl: OptionalNullableString }))
const RawRepositorySchema = Schema.Struct({
	nameWithOwner: Schema.String,
	defaultBranchRef: Schema.optionalKey(Schema.NullOr(Schema.Struct({ name: Schema.String }))),
})
const RawLabelSchema = Schema.Struct({
	name: Schema.String,
	color: OptionalNullableString,
})

export const RawMergeQueueEntrySchema = Schema.Struct({
	id: OptionalNullableString,
	position: Schema.Number,
	state: Schema.String,
	enqueuedAt: OptionalNullableString,
	estimatedTimeToMerge: OptionalNullableNumber,
	enqueuer: Schema.optionalKey(Schema.NullOr(Schema.Struct({ login: Schema.String }))),
})

// Fields every GraphQL search-node ("... on PullRequest", "... on Issue") shares.
const RawItemSearchCommonFields = {
	number: Schema.Number,
	title: Schema.String,
	state: Schema.String,
	createdAt: Schema.String,
	closedAt: OptionalNullableString,
	url: Schema.String,
	author: RawAuthorSchema,
	repository: RawRepositorySchema,
} as const

const RawStatusCheckRollupSchema = Schema.Struct({
	contexts: Schema.Struct({ nodes: Schema.Array(RawCheckContextSchema) }),
})

const feedbackFields = {
	viewerDidAuthor: Schema.Boolean,
	author: Schema.NullOr(Schema.Struct({ __typename: Schema.String, login: Schema.String })),
}
const connection = <T extends Schema.Top>(node: T) => Schema.Struct({ nodes: Schema.Array(Schema.NullOr(node)) })
const feedbackConnection = <T extends Schema.Top>(node: T) => Schema.Struct({ totalCount: Schema.Number, nodes: Schema.Array(Schema.NullOr(node)) })
const RawPullRequestSummaryFields = {
	id: OptionalNullableString,
	assignees: Schema.optionalKey(connection(Schema.Struct({ login: Schema.String, isViewer: Schema.Boolean }))),
	reviewRequests: Schema.optionalKey(
		connection(
			Schema.Struct({
				requestedReviewer: Schema.NullOr(
					Schema.Struct({
						login: Schema.optionalKey(Schema.String),
						isViewer: Schema.optionalKey(Schema.Boolean),
						combinedSlug: Schema.optionalKey(Schema.String),
					}),
				),
			}),
		),
	),
	comments: Schema.optionalKey(feedbackConnection(Schema.Struct(feedbackFields))),
	reviews: Schema.optionalKey(feedbackConnection(Schema.Struct({ ...feedbackFields, bodyText: Schema.String, comments: Schema.Struct({ totalCount: Schema.Number }) }))),
	...RawItemSearchCommonFields,
	updatedAt: Schema.String,
	isDraft: Schema.Boolean,
	reviewDecision: NullableString,
	autoMergeRequest: Schema.NullOr(Schema.Unknown),
	mergeQueueEntry: Schema.optionalKey(Schema.NullOr(RawMergeQueueEntrySchema)),
	merged: Schema.Boolean,
	headRefOid: Schema.String,
	headRefName: Schema.String,
	baseRefName: Schema.String,
} as const

export const RawPullRequestSummaryNodeSchema = Schema.Struct({
	...RawPullRequestSummaryFields,
	statusCheckRollup: Schema.optionalKey(Schema.NullOr(RawStatusCheckRollupSchema)),
})

export const RawPullRequestNodeSchema = Schema.Struct({
	...RawPullRequestSummaryFields,
	body: Schema.String,
	labels: Schema.Struct({ nodes: Schema.Array(RawLabelSchema) }),
	additions: Schema.Number,
	deletions: Schema.Number,
	changedFiles: Schema.Number,
	statusCheckRollup: Schema.optionalKey(Schema.NullOr(RawStatusCheckRollupSchema)),
})

// ---------------------------------------------------------------------------
// GraphQL response wrappers
// ---------------------------------------------------------------------------

const PageInfoSchema = Schema.Struct({
	hasNextPage: Schema.Boolean,
	endCursor: NullableString,
})

export const PullRequestDetailResponseSchema = Schema.Struct({
	data: Schema.Struct({
		repository: Schema.NullOr(
			Schema.Struct({
				pullRequest: Schema.NullOr(RawPullRequestNodeSchema),
			}),
		),
	}),
})

export const SearchResponseSchema = <Item extends Schema.Top>(item: Item) =>
	Schema.Struct({
		data: Schema.Struct({
			search: Schema.Struct({
				nodes: Schema.Array(Schema.NullOr(item)),
				pageInfo: PageInfoSchema,
			}),
		}),
	})

export const SearchEdgesResponseSchema = <Item extends Schema.Top>(item: Item) =>
	Schema.Struct({
		data: Schema.Struct({
			search: Schema.Struct({
				edges: Schema.Array(
					Schema.NullOr(
						Schema.Struct({
							cursor: Schema.String,
							node: Schema.NullOr(item),
						}),
					),
				),
				pageInfo: PageInfoSchema,
			}),
		}),
	})
export const ViewerSchema = Schema.Struct({ login: Schema.String })

export const RepositoryMergeMethodsResponseSchema = Schema.Struct({
	squashMergeAllowed: Schema.Boolean,
	mergeCommitAllowed: Schema.Boolean,
	rebaseMergeAllowed: Schema.Boolean,
})

export const MergeInfoResponseSchema = Schema.Struct({
	number: Schema.Number,
	title: Schema.String,
	state: Schema.String,
	isDraft: Schema.Boolean,
	mergeable: Schema.String,
	reviewDecision: NullableString,
	autoMergeRequest: Schema.NullOr(Schema.Unknown),
	statusCheckRollup: Schema.Array(RawCheckContextSchema),
})

export const PullRequestAdminMergeResponseSchema = Schema.Struct({
	data: Schema.Struct({
		repository: Schema.Struct({
			pullRequest: Schema.NullOr(Schema.Struct({ viewerCanMergeAsAdmin: Schema.Boolean, mergeQueue: Schema.NullOr(Schema.Struct({ id: Schema.String })) })),
		}),
	}),
})

export const RawRepositoryMergeQueueEntryNodeSchema = Schema.Struct({
	...RawMergeQueueEntrySchema.fields,
	pullRequest: Schema.NullOr(RawPullRequestSummaryNodeSchema),
})

export const RepositoryMergeQueueResponseSchema = Schema.Struct({
	data: Schema.Struct({
		repository: Schema.NullOr(
			Schema.Struct({
				defaultBranchRef: Schema.optionalKey(Schema.NullOr(Schema.Struct({ name: Schema.String }))),
				mergeQueue: Schema.NullOr(
					Schema.Struct({
						entries: Schema.Struct({
							nodes: Schema.Array(Schema.NullOr(RawRepositoryMergeQueueEntryNodeSchema)),
						}),
					}),
				),
			}),
		),
	}),
})

export const PullRequestNodeIdResponseSchema = Schema.Struct({
	data: Schema.Struct({
		repository: Schema.NullOr(
			Schema.Struct({
				pullRequest: Schema.NullOr(Schema.Struct({ id: Schema.String })),
			}),
		),
	}),
})

// ---------------------------------------------------------------------------
// Workflow run schemas (`gh run list` / `gh run view --json jobs`)
// ---------------------------------------------------------------------------

export const RawRunStepSchema = Schema.Struct({
	number: Schema.Number,
	name: Schema.String,
	status: Schema.String,
	conclusion: NullableString,
	startedAt: OptionalNullableString,
	completedAt: OptionalNullableString,
})

export const RawRunJobSchema = Schema.Struct({
	databaseId: Schema.Number,
	name: Schema.String,
	status: Schema.String,
	conclusion: NullableString,
	startedAt: OptionalNullableString,
	completedAt: OptionalNullableString,
	url: OptionalNullableString,
	steps: Schema.optionalKey(Schema.NullOr(Schema.Array(RawRunStepSchema))),
})

export const RawWorkflowRunSchema = Schema.Struct({
	databaseId: Schema.Number,
	number: Schema.Number,
	attempt: OptionalNullableNumber,
	workflowName: OptionalNullableString,
	name: OptionalNullableString,
	displayTitle: OptionalNullableString,
	event: OptionalNullableString,
	headBranch: OptionalNullableString,
	headSha: OptionalNullableString,
	status: Schema.String,
	conclusion: NullableString,
	url: OptionalNullableString,
	createdAt: Schema.String,
	startedAt: OptionalNullableString,
	updatedAt: OptionalNullableString,
})

export const WorkflowRunListSchema = Schema.Array(RawWorkflowRunSchema)

export const WorkflowRunDetailsSchema = Schema.Struct({
	...RawWorkflowRunSchema.fields,
	jobs: Schema.optionalKey(Schema.NullOr(Schema.Array(RawRunJobSchema))),
})

export type RawWorkflowRun = typeof RawWorkflowRunSchema.Type
export type RawRunStep = typeof RawRunStepSchema.Type
export type RawRunJob = typeof RawRunJobSchema.Type
export type RawWorkflowRunDetails = typeof WorkflowRunDetailsSchema.Type

// ---------------------------------------------------------------------------
// Comment / file schemas (REST shapes)
// ---------------------------------------------------------------------------

export const PullRequestCommentSchema = Schema.Struct({
	id: Schema.optionalKey(Schema.NullOr(Schema.Union([Schema.Number, Schema.String]))),
	node_id: OptionalNullableString,
	body: OptionalNullableString,
	html_url: OptionalNullableString,
	url: OptionalNullableString,
	created_at: OptionalNullableString,
	submitted_at: OptionalNullableString,
	user: Schema.optionalKey(
		Schema.NullOr(
			Schema.Struct({
				login: OptionalNullableString,
				avatar_url: OptionalNullableString,
			}),
		),
	),
	path: OptionalNullableString,
	line: OptionalNullableNumber,
	original_line: OptionalNullableNumber,
	side: Schema.optionalKey(Schema.NullOr(DiffCommentSide)),
	in_reply_to_id: Schema.optionalKey(Schema.NullOr(Schema.Union([Schema.Number, Schema.String]))),
})

export const PullRequestFileSchema = Schema.Struct({
	filename: Schema.String,
	previous_filename: OptionalNullableString,
	status: OptionalNullableString,
	patch: OptionalNullableString,
})

export const CommentsResponseSchema = Schema.Union([Schema.Array(PullRequestCommentSchema), Schema.Array(Schema.Array(PullRequestCommentSchema))])

export const PullRequestFilesResponseSchema = Schema.Union([Schema.Array(PullRequestFileSchema), Schema.Array(Schema.Array(PullRequestFileSchema))])

export const RepoLabelsResponseSchema = Schema.Array(
	Schema.Struct({
		name: Schema.String,
		color: Schema.String,
	}),
)

// ---------------------------------------------------------------------------
// Derived type aliases
// ---------------------------------------------------------------------------

export type RawPullRequestSummaryNode = Schema.Schema.Type<typeof RawPullRequestSummaryNodeSchema>
export type RawPullRequestNode = Schema.Schema.Type<typeof RawPullRequestNodeSchema>
export type RawMergeQueueEntry = Schema.Schema.Type<typeof RawMergeQueueEntrySchema>
export type RawRepositoryMergeQueueResponse = Schema.Schema.Type<typeof RepositoryMergeQueueResponseSchema>
export type RawCheckContext = Schema.Schema.Type<typeof RawCheckContextSchema>
export type RawPullRequestComment = Schema.Schema.Type<typeof PullRequestCommentSchema>
export type RawPullRequestFile = Schema.Schema.Type<typeof PullRequestFileSchema>

export type SearchResponse<Item> = {
	readonly data: {
		readonly search: {
			readonly nodes: readonly (Item | null)[]
			readonly pageInfo: {
				readonly hasNextPage: boolean
				readonly endCursor: string | null
			}
		}
	}
}

export type PullRequestConnection<Item> = {
	readonly nodes: readonly (Item | null)[]
	readonly pageInfo: {
		readonly hasNextPage: boolean
		readonly endCursor: string | null
	}
}

// ---------------------------------------------------------------------------
// GraphQL fragments + documents
// ---------------------------------------------------------------------------

const STATUS_CHECK_FRAGMENT = `
        statusCheckRollup {
          contexts(first: 100) {
            nodes {
              __typename
              ... on CheckRun { name status conclusion }
              ... on StatusContext { context state }
            }
          }
        }`

const SUMMARY_FIELDS_FRAGMENT = `
        id
        number
        title
        isDraft
        assignees(first: 100) { nodes { login isViewer } }
        reviewRequests(first: 100) { nodes { requestedReviewer {
          ... on User { login isViewer }
          ... on Team { combinedSlug }
          ... on Bot { login }
        } } }
        comments(last: 100) { totalCount nodes { viewerDidAuthor author { __typename login } } }
        reviews(last: 100) { totalCount nodes {
          viewerDidAuthor author { __typename login } bodyText comments { totalCount }
        } }
        reviewDecision
        autoMergeRequest { enabledAt }
        mergeQueueEntry { id position state enqueuedAt estimatedTimeToMerge enqueuer { login } }
        state
        merged
        createdAt
        updatedAt
        closedAt
        url
        author { login avatarUrl(size: 64) }
        headRefOid
        headRefName
        baseRefName
		repository { nameWithOwner defaultBranchRef { name } }`

// Compose detail from summary — keeps the two in lock-step on field renames.
const DETAIL_FIELDS_FRAGMENT = `${SUMMARY_FIELDS_FRAGMENT}
		body
		additions
		deletions
		changedFiles
		labels(first: 20) { nodes { name color } }${STATUS_CHECK_FRAGMENT}`

export const pullRequestDetailQuery = `
query PullRequest($owner: String!, $name: String!, $number: Int!) {
  repository(owner: $owner, name: $name) {
    pullRequest(number: $number) {${DETAIL_FIELDS_FRAGMENT}
    }
  }
}
`

export const pullRequestSummarySearchQuery = `
query PullRequests($searchQuery: String!, $first: Int!, $after: String) {
  search(query: $searchQuery, type: ISSUE_ADVANCED, first: $first, after: $after) {
    nodes {
      ... on PullRequest {${SUMMARY_FIELDS_FRAGMENT}
      }
    }
    pageInfo { hasNextPage endCursor }
  }
}
`
export const pullRequestSummarySearchEdgesQuery = `
query PullRequests($searchQuery: String!, $first: Int!, $after: String) {
  search(query: $searchQuery, type: ISSUE_ADVANCED, first: $first, after: $after) {
    edges {
      cursor
      node {
        ... on PullRequest {${SUMMARY_FIELDS_FRAGMENT}
        }
      }
    }
    pageInfo { hasNextPage endCursor }
  }
}
`

export const repositoryMergeQueueQuery = `
query RepositoryMergeQueue($owner: String!, $name: String!, $branch: String) {
  repository(owner: $owner, name: $name) {
    defaultBranchRef { name }
    mergeQueue(branch: $branch) {
      entries(first: 100) {
        nodes {
          id
          position
          state
          enqueuedAt
          estimatedTimeToMerge
          enqueuer { login }
          pullRequest {${SUMMARY_FIELDS_FRAGMENT}
          }
        }
      }
    }
  }
}
`

export const pullRequestNodeIdQuery = `
query PullRequestNodeId($owner: String!, $name: String!, $number: Int!) {
  repository(owner: $owner, name: $name) {
    pullRequest(number: $number) {
      id
    }
  }
}
`

export const dequeuePullRequestMutation = `
mutation DequeuePullRequest($id: ID!) {
  dequeuePullRequest(input: { id: $id }) {
    clientMutationId
  }
}
`
