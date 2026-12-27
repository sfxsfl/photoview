package graphql_endpoint

import (
	"context"
	"log"
	"time"

	"github.com/99designs/gqlgen/graphql"

	graphql_handler "github.com/99designs/gqlgen/graphql/handler"
	"github.com/99designs/gqlgen/graphql/handler/extension"
	"github.com/99designs/gqlgen/graphql/handler/lru"
	"github.com/99designs/gqlgen/graphql/handler/transport"
	photoview_graphql "github.com/photoview/photoview/api/graphql"
	"github.com/photoview/photoview/api/graphql/auth"
	"github.com/photoview/photoview/api/graphql/resolvers"
	"github.com/photoview/photoview/api/server"
	"github.com/photoview/photoview/api/utils"
	"github.com/vektah/gqlparser/v2/ast"
	"gorm.io/gorm"
)

func GraphqlEndpoint(db *gorm.DB) *graphql_handler.Server {
	graphqlResolver := resolvers.NewRootResolver(db)
	graphqlDirective := photoview_graphql.DirectiveRoot{}
	graphqlDirective.IsAdmin = photoview_graphql.IsAdmin
	graphqlDirective.IsAuthorized = photoview_graphql.IsAuthorized

	graphqlConfig := photoview_graphql.Config{
		Resolvers:  &graphqlResolver,
		Directives: graphqlDirective,
	}

	graphqlServer := graphql_handler.New(photoview_graphql.NewExecutableSchema(graphqlConfig))
	graphqlServer.AddTransport(transport.Websocket{
		KeepAlivePingInterval: 10 * time.Second,
		Implementation:        server.WebsocketImplementation(utils.DevelopmentMode()),
		InitFunc:              auth.AuthWebsocketInit(),
	})
	graphqlServer.AddTransport(transport.Options{})
	graphqlServer.AddTransport(transport.GET{})
	graphqlServer.AddTransport(transport.POST{})
	graphqlServer.AddTransport(transport.MultipartForm{})

	graphqlServer.SetQueryCache(lru.New[*ast.QueryDocument](1000))

	// slow requests and errors go to the server log, which admins read in
	// the settings
	graphqlServer.AroundResponses(logResponses)

	graphqlServer.Use(extension.AutomaticPersistedQuery{
		Cache: lru.New[string](100),
	})

	if utils.DevelopmentMode() {
		graphqlServer.Use(extension.Introspection{})
	}

	return graphqlServer
}

// slowRequest is how long a request takes before it is logged as slow.
const slowRequest = time.Second

func logResponses(ctx context.Context, next graphql.ResponseHandler) *graphql.Response {
	response := next(ctx)
	if response == nil || !graphql.HasOperationContext(ctx) {
		return response
	}
	op := graphql.GetOperationContext(ctx)
	name := op.OperationName
	if name == "" && op.Operation != nil {
		name = string(op.Operation.Operation)
	}
	who := "-"
	if user := auth.UserFromContext(ctx); user != nil {
		who = user.Username
	}
	took := time.Since(op.Stats.OperationStart)
	if took >= slowRequest {
		log.Printf("SLOW graphql %s took %s (user %s)", name, took.Round(time.Millisecond), who)
	}
	for _, err := range response.Errors {
		log.Printf("ERROR graphql %s (user %s): %s", name, who, err.Message)
	}
	return response
}
